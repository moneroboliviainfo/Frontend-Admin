# Avisos de reposición y etapas de los traslados

Dos cosas nuevas sobre `/branch-transfers` (ver
[11-central-warehouse-and-branch-transfers.md](11-central-warehouse-and-branch-transfers.md)):

1. **Avisos de reposición**: una tienda le **avisa** a la bodega principal qué
   mercadería necesita, y la central se la manda como una **reposición**.
   Nombres desde el 26/11: **reposición** = todo lo que la central le manda a
   una tienda (`type: "replenishment"`); **aviso de reposición** = lo que la
   tienda le pide (`fromRequest: true`). Antes, a lo que manda la central se
   le decía "envío" y al aviso, "reposición" (ver el changelog
   [17](17-changelog-2026-11.md)).
2. **Etapa y acciones calculadas por el backend** (`stage`, `stageLabel`,
   `allowedActions`) en **todos** los traslados: el front ya no tiene que
   deducir qué mostrar ni qué botones habilitar a partir de `status`, plazos,
   plata y quién mira.

Todas las rutas van bajo `/api` (omitido acá). Confirmá los shapes en Swagger
(`/api/docs`, tag *Branch Transfers*).

---

## 1. Avisos de reposición

### 1.1 La idea

- La tienda pide **solo qué variantes** necesita, **sin cantidad**. Cuánto se
  manda de cada una lo decide la central al atenderlo.
- **No hace falta que haya stock en la central** para avisar: el aviso
  queda esperando hasta que la central lo atienda.
- Cada tienda tiene **un solo aviso abierto** a la vez. Avisar de nuevo
  **agrega** las variantes al que ya está abierto (las que ya estaban se
  ignoran). Funciona como un "carrito".
- Internamente es una reposición (`type: "replenishment"`) con
  **`fromRequest: true`** que todavía no salió. Una vez atendido, sigue
  **exactamente** el flujo de cualquier reposición: recibir (entra al **depósito** de la tienda), marcar
  perdido, revisar faltantes.

```
TIENDA (MANAGER/CASHIER)                         CENTRAL (ADMIN/SUPERVISOR)
POST /branch-transfers/replenishment-requests
  → status "pending_dispatch"  (no mueve stock)
  ↺ agregar variantes / quitar variantes
  ↺ anular                                       ve "Aviso por atender" (replenishmentRequestsPending)
                                                 POST /branch-transfers/replenishment-requests/:id/attend
                                                   ├─ manda algo → "in_transit" (sale de la bodega ahora)
                                                   └─ todo en 0  → "not_found" (aviso rechazado, nota obligatoria)
POST /branch-transfers/receive/:id   { ..., "location?": "sales_floor" }
  → "received", entra al DEPÓSITO de la tienda (por defecto)
    o directo al PISO con "location": "sales_floor" (vendible al instante)
POST /stock-transfers (warehouse_to_floor) solo si entró al depósito
```

### 1.2 Avisar (o agregar variantes)

```
POST /branch-transfers/replenishment-requests                  (MANAGER, CASHIER)
{
  "variantIds": [12, 13, 40],
  "note?": "Se acabaron las M y L"
}
→ 201 BranchTransfer   (el aviso abierto de la tienda, con todas sus líneas)
```

- Si la tienda **no tiene** un aviso abierto, se crea. Si **ya tiene**, se
  le agregan las variantes que no estén; las repetidas se ignoran (no es
  error).
- `note` se **agrega** a la nota existente en una línea nueva (no la
  reemplaza).
- Cada línea nueva tiene **`quantity: null`** (no hay cantidad pedida).
- `requestedBy` es quien **abrió** el aviso; si otro agrega variantes
  después, no queda registrado quién.

Errores:
- `400` si `variantIds` está vacío, trae repetidos o algo que no es un entero
  positivo.
- `404 Variante(s) no encontrada(s): 12, 99` (no existe o está borrada).
- `403` para ADMIN/SUPERVISOR: avisan las tiendas, la central atiende.

Respuesta (la tienda la ve así mientras espera):

```jsonc
{
  "id": 57,
  "type": "replenishment",
  "fromRequest": true,
  "status": "pending_dispatch",
  "stage": "awaiting_central",
  "stageLabel": "Aviso enviado",
  "allowedActions": ["addVariants", "removeVariant", "cancel"],
  "pendingReview": false,
  "note": "Se acabaron las M y L\nTambién el jean 32",   // las notas se suman, una por línea
  "sourceBranchId": 1,  "sourceBranch": { "id": 1, "name": "Bodega principal" },
  "destinationBranchId": 3, "destinationBranch": { "id": 3, "name": "Tienda Sur" },
  "requestedBy": { "id": 7, "name": "cajeroA" }, "requestedAt": "2026-10-19T14:02:11.000Z",
  "dispatchedBy": null, "dispatchedAt": null,
  "notFoundNote": null,
  "items": [
    {
      "id": 31, "variantId": 12,
      "variant": { "id": 12, "size": { "id": 2, "name": "M" },
                   "productColor": { "id": 5, "product": { "id": 1, "name": "Polera" },
                                     "color": { "id": 3, "name": "Negro", "code": "#000" } } },
      "quantity": null, "dispatchedQuantity": null, "receivedQuantity": null
    }
  ]
  // + el resto de los campos de un traslado (ver 11 §6), en null
}
```

La central ve **el mismo** aviso con `stage: "to_attend"`,
`stageLabel: "Aviso por atender"` y `allowedActions: ["attend"]` — la central no
lo anula: si no lo va a mandar, lo **rechaza** al atenderlo (todo en 0, ver
§1.4 y §1.5).

### 1.3 Quitar una variante

```
DELETE /branch-transfers/replenishment-requests/:id/items/:itemId     (MANAGER, CASHIER)
→ 200 BranchTransfer
```

- `itemId` es el `id` de la línea (`items[].id`), **no** el `variantId`.
- Solo mientras está pendiente (`409 No se puede quitar variantes del
  aviso: el traslado #N ya fue despachado`, etc.).
- Si era **la última**, el aviso queda **anulado** (`cancelled`, con
  `cancelNote: "Se quitó la última variante del aviso"`), no vacío.
- Otra tienda, o un id que no es un aviso → `404`.

### 1.4 Atender o rechazar (la central)

**Para armar la pantalla** la central necesita, por línea, cuánto hay en la
bodega. El detalle del aviso **no** trae el stock: pedilo por color
de producto (cada línea trae `variant.productColor.id`) con
`GET /variants/:productColorId?branchId=<destinationBranchId>` — el
`branchId` es **obligatorio** para ADMIN/SUPERVISOR (sin él, `403`). Usá la
tienda destino: cada talla trae `centralWarehouseStock` (lo que hay en la
bodega, sea cual sea la sucursal) y además lo que la tienda ya tiene
(`availableStock`, `warehouseStock`), útil para decidir cuánto mandar.
Agrupá las líneas por `productColor.id` para hacer una llamada por color, no
por línea. Ofrecé como máximo de cada línea su `centralWarehouseStock`.

```
POST /branch-transfers/replenishment-requests/:id/attend      (ADMIN, SUPERVISOR)
{
  "items": [
    { "transferItemId": 31, "quantity": 6 },
    { "transferItemId": 32, "quantity": 0 },
    { "transferItemId": 33, "quantity": 10 }
  ],
  "note?": "Las L no había"
}
→ 201 BranchTransfer   (ya en "in_transit" o "not_found", con la vista de la central)
```

- Hay que mandar **todas las líneas**, cada una con su cantidad (≥ 0).
  `0` = esa variante no se manda.
- **Alguna línea > 0** → `in_transit`. El stock sale del depósito de la
  bodega **en este momento** (al pedir no se movió nada). `note` es opcional.
- **Todas en 0** → **aviso rechazado**: `status: "not_found"`, `note`
  **obligatoria**.
- La nota de la central queda en **`notFoundNote`** (en un aviso ese
  campo es "nota de la central", no "no encontrado"). `notFoundBy` /
  `notFoundAt` solo se llenan si la rechazó.
- Lo que no se manda **no es un faltante**: un aviso atendido nunca queda
  "por revisar" por eso.

Errores:
- `400 Faltan las líneas: 34` — la tienda **agregó** una variante después de
  que abriste la pantalla. Recargá el detalle y volvé a mandar.
- `400 La línea 31 no es de este traslado...` — la tienda **quitó** esa
  variante. Recargá.
- `400 Stock insuficiente en la bodega principal para la variante 12: disponible 4, solicitado 6` — no se hace parcial: bajá esa cantidad.
- `400 No se manda nada (se rechaza el aviso): la nota es obligatoria`.
- `409 No se puede atender el aviso: el traslado #N fue anulado` — la
  tienda lo anuló mientras tanto.
- `404 Aviso de reposición #N no encontrado` — el id es una reposición directa o un pedido.
- `404 Variant ID N not found` — una variante se borró mientras el
  aviso esperaba: mandala en `0`.

### 1.5 Anular

`POST /branch-transfers/cancel/:id` (el mismo de siempre). Para avisos:

| Estado | La tienda que avisó (M/C) | ADMIN / SUPERVISOR |
|---|---|---|
| `pending_dispatch` | ✅ (no mueve stock) | ❌ `409` — se **rechaza** al atenderlo |
| `in_transit` | ❌ `409` | ✅ vuelve a la bodega **lo que se despachó** (nota obligatoria) |

Para **rechazar** un aviso, la central usa `attend` con todo en 0
(queda `not_found` = "Aviso rechazado", nota obligatoria) — `cancel` sobre un
aviso pendiente da `409`. Así "la central lo rechazó" y "la tienda lo
anuló" nunca se confunden.

Si la tienda se **desactivó** mientras el aviso esperaba, atenderlo
mandando algo da `409 ... está inactiva`: se rechaza (todo en 0).

### 1.6 Recibir, perdido, faltantes

Igual que cualquier reposición ([11 §3 y §4](11-central-warehouse-and-branch-transfers.md)):
se reciben **solo las líneas que salieron** (`dispatchedQuantity > 0`).
**Todo** entra a un mismo lugar, que elige la tienda con `location`: depósito
(por defecto) o directo al piso (`"sales_floor"`). Como la tienda suele avisar
porque le falta en el piso, lo normal es ofrecer "Recibir al piso"
como opción principal. Para repartir, recibí todo en un lugar y mové el resto
con `/stock-transfers`.

En el kardex y el Excel, una reposición por aviso se ve igual que cualquier reposición: salida
`reposicion_bodega` ("Reposición desde bodega") en la bodega al atender el aviso, `recepcion`
en la tienda al recibirla, `reposicion_anulada` si se anula en camino (ver
[11 §8](11-central-warehouse-and-branch-transfers.md)). Mientras el aviso está
pendiente o si se rechaza, no aparece en el kardex (no movió stock).

### 1.7 Un solo aviso abierto: casos raros

- Dos cajeros avisan a la vez → terminan en el **mismo** aviso.
- La tienda agrega variantes **mientras** la central lo está atendiendo →
  como ya no está pendiente, se crea un **aviso nuevo** con esas
  variantes.

---

## 2. Marca "ya se avisó" en las variantes

Todas las respuestas de stock del panel traen, por variante:

```jsonc
{ "id": 12, "availableStock": 0, "warehouseStock": 0, "centralWarehouseStock": 40,
  "inTransitStock": 0, "pendingReplenishmentRequest": true }
```

| Dónde | `pendingReplenishmentRequest` |
|---|---|
| `GET /variants`, `GET /variants/:id` (con la sucursal) | la variante está en el aviso **pendiente de esa sucursal** |
| `GET /products/:id`, `GET /outfits/:id` (vista general, sin sucursal) | está en el aviso pendiente de **alguna** tienda |
| `GET /variants/branch-stock/...` | un `pendingReplenishmentRequest` **por tienda** (para la central al armar una reposición) |
| storefront (`web-page/*`) | **no viene** |

- Es un **sí/no**, no una cantidad (los avisos no tienen cantidad).
- Se calcula al consultar: **desaparece sola** cuando el aviso se
  atiende (pasa a `inTransitStock`), se rechaza o se anula.
- No se actualiza sola en pantalla: si otro cajero pidió hace un momento, la
  pantalla muestra lo viejo hasta recargar. Como pedir una variante repetida
  **no es error** (se ignora), eso no rompe nada.
- Para abrir el aviso: `GET /branch-transfers?fromRequest=true&status=pending_dispatch`.

---

## 3. Consultas

### Filtro nuevo

```
GET /branch-transfers?fromRequest=true|false
```

`true` = solo avisos (pendientes, atendidos o rechazados); `false` = el resto; omitido = todo. Se
combina con los demás filtros:

| Pantalla | Query |
|---|---|
| Central: "Avisos por atender" | `fromRequest=true&status=pending_dispatch` |
| Tienda: "Mi aviso abierto" | `fromRequest=true&status=pending_dispatch` (0 o 1 resultado) |
| Tienda: historial de avisos | `fromRequest=true` |
| Reposiciones que mandó la central por su cuenta | `type=replenishment&fromRequest=false` |
| Todo lo que llega de la central | `type=replenishment` |

### `pending-count`

```
→ { "toDispatch": 1, "replenishmentRequestsPending": 1, "toReceive": 2, "inTransit": 0,
    "returnsToReceive": 0, "pendingReview": 1, "awaitingPickup": 3, "pendingRefunds": 0,
    "awaitingPayment": 1 }
```

| Campo | Cambio |
|---|---|
| `replenishmentRequestsPending` | **nuevo**. Tienda: `1` si tiene su aviso abierto, si no `0`. Central (sin `branchId`): cuántas tiendas esperan ser atendidas |
| `toDispatch` | ya **no** cuenta avisos (antes, sin `branchId`, contaba todo lo `pending_dispatch`). Para una tienda no cambia nada |
| `toReceive` | incluye todas las reposiciones en camino a la tienda (directas o por aviso) |
| `awaitingPickup` | ya no cuenta pedidos recibidos **sin ninguna prenda** (llegó todo en 0) |
| `awaitingPayment` | **nuevo (27/11)**. Pedidos por QR sin pagar (`pending_payment`, QR vivo o vencido) que hizo **mi tienda**. Un QR vencido no se anula solo: la tienda genera otro QR o anula |

**Contador de la tienda** (lo que requiere acción): `awaitingPayment +
toDispatch + toReceive + awaitingPickup + pendingRefunds`. **No** sumes `inTransit` (informativo) ni
`pendingReview` (solo lo resuelve la central). `replenishmentRequestsPending` en la
tienda tampoco es una acción (espera a la central): mostralo como estado.

**Contador de la central**: `replenishmentRequestsPending + pendingReview` (+
`returnsToReceive` desde el 23/10, ver [16](16-central-returns.md)).

### Forma: lo que cambia en cada traslado

```jsonc
{
  "fromRequest": true,               // true = salió de un aviso; false en reposiciones directas y en los otros tipos
  "notFoundNote": "Las L no había",    // en un aviso = nota de la central
  "items": [
    { "id": 31, "variantId": 12,
      "quantity": null,                // ⚠️ null en avisos (no hay cantidad pedida)
      "dispatchedQuantity": 6,         // lo que mandó la central (null = no atendida)
      "receivedQuantity": null }
  ],
  // nuevos en TODOS los traslados (sección 4):
  "stage": "to_receive",
  "stageLabel": "Por recibir",
  "allowedActions": ["receive"],
  "pendingReview": false
}
```

En un aviso, para mostrar la línea usá `dispatchedQuantity` ("mandado"),
no `quantity`. No calcules "no encontrado" (`quantity − dispatchedQuantity`)
en avisos.

---

## 4. Etapa y acciones (`stage`, `stageLabel`, `allowedActions`)

Cada traslado — en `GET /branch-transfers`, `GET /branch-transfers/:id` **y en
la respuesta de cada acción** (crear, despachar, recibir, anular…) — trae:

| Campo | Qué es |
|---|---|
| `stage` | etapa estable (para lógica y colores) |
| `stageLabel` | el texto a mostrar, en español |
| `allowedActions` | los botones a mostrar **ahora**, para **quien mira** |
| `pendingReview` | faltantes por revisar ya revisables (badge "Por revisar") |
| `forCustomer` | (desde el 24/11) `true` = pedido entre sucursales **para un cliente** (cobrado); `false` = pedido para la tienda, o cualquier otro tipo de traslado |

**Quien mira** = la sucursal del usuario (MANAGER/CASHIER) o la **central**
(ADMIN/SUPERVISOR). Un admin que filtra `?branchId=5` sigue viendo las
acciones de la central (no puede recibir ni despachar por la tienda 5).

**Regla para el front**: dibujá `stageLabel` y un botón por cada acción de
`allowedActions`. No calcules estados, plazos ni permisos por tu cuenta. El
backend igual valida cada acción (si la pantalla quedó vieja, responde
`409`/`400`: recargá).

### 4.1 Acciones → endpoint

| Acción | Endpoint / qué hace el front |
|---|---|
| `dispatch` | `POST /branch-transfers/dispatch/:id` |
| `attend` | `POST /branch-transfers/replenishment-requests/:id/attend` (atender o rechazar el aviso) |
| `receive` | `POST /branch-transfers/receive/:id` — en una devolución (`type: "central_return"`, la ve la central): `POST /branch-transfers/returns/:id/receive` |
| `cancel` | `POST /branch-transfers/cancel/:id` |
| `markLost` | `POST /branch-transfers/mark-lost/:id` |
| `review` | `POST /branch-transfers/review/:id` |
| `refund` | `POST /branch-transfers/requests/:id/refund` (caja abierta) |
| `generateQr` | `POST /payments/generate-qr/request/:id` |
| `pickupInPos` | abrir el POS con este `branchTransferId` (venta de retiro) |
| `markNotPickedUp` | `POST /branch-transfers/pickup/:id` con `{ status: "not_picked_up", note }` (nota obligatoria: el cliente pierde el anticipo) |
| `addVariants` | `POST /branch-transfers/replenishment-requests` (agregar al aviso) |
| `removeVariant` | `DELETE /branch-transfers/replenishment-requests/:id/items/:itemId` (por línea) |

### 4.2 Reposición directa (`replenishment`, `fromRequest: false`)

| `status` | Tienda destino | Central |
|---|---|---|
| `in_transit` | `to_receive` · Por recibir · `[receive]` | `in_transit` · En camino · `[cancel, markLost]` |
| `received` | `received` · Recibido | `received` · Recibido |
| `cancelled` | `cancelled` · Anulado | ídem |
| `lost` | `lost` · Perdido | ídem |

### 4.3 Aviso de reposición → reposición (`replenishment`, `fromRequest: true`)

| `status` | Tienda que la pidió | Central |
|---|---|---|
| `pending_dispatch` | `awaiting_central` · Aviso enviado · `[addVariants, removeVariant, cancel]` | `to_attend` · Aviso por atender · `[attend]` |
| `in_transit` | `to_receive` · Por recibir · `[receive]` | `in_transit` · En camino · `[cancel, markLost]` |
| `not_found` | `rejected` · Aviso rechazado | ídem |
| `received` / `cancelled` / `lost` | como la reposición directa | ídem |

### 4.4 Pedido entre sucursales (`branch_request`)

A = tienda que pidió (destino), B = tienda que despacha (origen).

Dos clases (desde el 24/11, ver [11 §5.3](11-central-warehouse-and-branch-transfers.md)):
**para un cliente** (`forCustomer: true`, siempre cobrado) y **pedido
para la tienda** (`forCustomer: false`, sin cobro ni cliente). Son iguales
hasta que A lo recibe; ahí el pedido para la tienda termina en "Recibido".

| Situación | A | B | Central |
|---|---|---|---|
| `pending_payment`, QR vigente | `awaiting_payment` · Esperando pago QR · `[generateQr, cancel]` | (no lo ve) | `awaiting_payment` · `[cancel]` |
| `pending_payment`, QR vencido | `payment_expired` · QR vencido · `[generateQr, cancel]` | (no lo ve) | `payment_expired` · `[cancel]` |
| `pending_dispatch` | `awaiting_dispatch` · Esperando despacho · `[cancel]` | `to_dispatch` · Por despachar · `[dispatch]` | `awaiting_dispatch` · `[cancel]` |
| `in_transit` | `to_receive` · Por recibir · `[receive]` | `in_transit` · En camino | `in_transit` · `[markLost]` |
| `not_found` | `not_found` · No encontrado | ídem | ídem |
| `received`, **pedido para la tienda** | `received` · Recibido | `delivered` · Entregado | `received` |
| `received`, para un cliente, esperando | `awaiting_customer` · Esperando al cliente · `[pickupInPos, markNotPickedUp]` | `delivered` · Entregado | `awaiting_customer` |
| `received`, venta de retiro vigente | `picked_up` · Retirado | `delivered` | `picked_up` |
| `received`, marcado no retirado | `not_picked_up` · No retirado | `delivered` | `not_picked_up` |
| `received`, venció el plazo sin retiro | `pickup_expired` · Plazo vencido (sin acciones) | `delivered` | `pickup_expired` |
| `received` sin ninguna prenda (llegó todo en 0) | `received` · Recibido | `delivered` | `received` |
| `cancelled` / `lost` | `cancelled` · Anulado / `lost` · Perdido | ídem | ídem |

Un pedido para un cliente se retira **únicamente** con la venta enlazada en
el POS (para descontar el anticipo). La acción `linkPickupSale` (retiro a
mano) **ya no existe**.

**Plazo vencido**: el anticipo se perdió y la prenda volvió a la venta; el
pedido ya no se enlaza. Si el cliente igual quiere la prenda, se le vende
sin enlazar el pedido.

"Esperando al cliente" usa la misma regla que el filtro `awaitingPickup`: la
lista y la etiqueta nunca se contradicen.

### 4.4 bis Devolución a la bodega (`central_return`, desde el 23/10)

Ver [16-central-returns.md](16-central-returns.md).

| `status` | Tienda que devuelve (origen) | Central |
|---|---|---|
| `in_transit` | `in_transit` · En camino · `[cancel]` | `to_receive` · Por recibir · `[receive, cancel, markLost]` |
| `received` | `received` · Recibido | `received` · Recibido |
| `cancelled` / `lost` | `cancelled` · Anulado / `lost` · Perdido | ídem |

### 4.5 Acciones que se suman a cualquier etapa

| Acción | Cuándo | Quién |
|---|---|---|
| `refund` | `refundPending > 0` (se le debe plata al cliente) | A |
| `review` | `pendingReview: true` | central |

Ej.: un pedido cobrado `not_found`, para A: "No encontrado" + badge
"Devolución pendiente Bs `refundPending`" + botón `refund`.

### 4.6 Plazo de un pedido recibido

En `awaiting_customer` mostrá **un solo** plazo: `pickupDeadline` →
"Apartado y esperando al cliente hasta…". `holdUntil` trae la misma fecha
(se mantiene por compatibilidad). En un pedido para la tienda los dos vienen `null`.

---

## 5. Pantallas sugeridas

**Recomendado: una sola vista de listado para todos los traslados y todos
los roles — ver §6.** Lo que sigue es la **alternativa** si se prefiere
separar por propósito en dos menús. Elegí una de las dos, no las dos a la
vez. La pantalla de **detalle** (al final de esta sección) es la misma en
cualquier caso.

Alternativa — organizar por **propósito**, no por endpoint: dos menús.

**Menú "Movimientos de stock"** (inventario: sin cliente ni plata)

| Pestaña | Quién | Query |
|---|---|---|
| Aviso de reposición | Tienda | `fromRequest=true&status=pending_dispatch` → editar su "carrito" (`addVariants`/`removeVariant`), anular; historial con `fromRequest=true` |
| Reposiciones de la central | Tienda | `type=replenishment` (directas + avisos atendidos) → `receive` |
| Bodega ↔ Tienda | Tienda | `/stock-transfers` (ver [06](06-inventory-and-warehouse.md)) |
| Devoluciones a la bodega | Tienda | `type=central_return` → "Devolver a bodega" (`POST /branch-transfers/returns`), `cancel` mientras va en camino (ver [16](16-central-returns.md)) |
| Devoluciones por recibir | Central | `type=central_return&status=in_transit` → `receive` (`returns/:id/receive`) |
| Aviso por atender | Central | `fromRequest=true&status=pending_dispatch` → pantalla de atención: por línea, variante + `centralWarehouseStock` + cantidad a mandar |
| Nueva reposición / En camino / Por revisar | Central | como en [11 §9](11-central-warehouse-and-branch-transfers.md) |

En el catálogo/inventario de la tienda: botón **"Avisar a la central"** por
variante (o selección múltiple), deshabilitado con la marca "Ya se avisó"
si `pendingReplenishmentRequest` es `true`.

**Menú "Pedidos entre sucursales"**: "Que pedí"
(`type=branch_request&direction=incoming`) y "Que me pidieron"
(`type=branch_request&direction=outgoing`), con dos pestañas en cada uno:
**"Para clientes"** (`forCustomer=true`: anticipo, retiro) y
**"Para la tienda"** (`forCustomer=false`: stock entre tiendas, sin cliente) —
ver [11 §5](11-central-warehouse-and-branch-transfers.md) y
[13](13-prepaid-branch-requests.md).

**Detalle (una sola pantalla para los tres tipos)**: encabezado con
`stageLabel` (+ badges "Por revisar" si `pendingReview`, "Devolución
pendiente" si `refundPending > 0`), línea de tiempo con las fechas y actores
(`requestedAt/By`, `dispatchedAt/By`, `receivedAt/By`…), tabla de líneas y,
abajo, un botón por acción de `allowedActions`.

## 6. Una sola vista para todo (recomendada)

**Una sola pantalla de listado** sirve para todos los traslados y para
todos los roles:
`GET /branch-transfers` sin `type` devuelve los tres tipos juntos, y cada
fila trae su `stage`/`stageLabel`/`allowedActions` ya calculados para quien
mira.

**Qué distingue cada fila**:

| En el front | Cómo viene |
|---|---|
| Pedido para un cliente | `type: "branch_request"`, `forCustomer: true` |
| Pedido para la tienda | `type: "branch_request"`, `forCustomer: false` |
| Reposición directa (la central la mandó por su cuenta) | `type: "replenishment"`, `fromRequest: false` |
| Aviso de reposición (mientras espera) / reposición por aviso (ya atendido) | `type: "replenishment"`, `fromRequest: true` |
| Devolución a la central | `type: "central_return"` |

Columnas comunes: número, tipo, origen → destino, `stageLabel`, fecha
(`requestedAt`) y quién lo pidió. Los datos del cliente y del anticipo solo
existen en los pedidos para un cliente; en un aviso de reposición
pendiente, `items.quantity` viene `null`.

**Filtros: dos preguntas separadas, no una fila de 11 chips.** Mezclar en
una sola fila "qué tengo que hacer" (Por recibir, Por despachar…) con "qué
clase de traslado es" (Pedidos, Reposiciones…) satura la pantalla. Se
separan así (desde el 27/11):

**1. Chips "Por hacer"**, con el contador de
`GET /branch-transfers/pending-count`. Cada rol ve solo los suyos, más
**Todos** (sin filtro):

| Rol | Chip | Contador | Query de la lista |
|---|---|---|---|
| Tienda | Esperando pago | `awaitingPayment` | `status=pending_payment` |
| Tienda | Por despachar | `toDispatch` | `status=pending_dispatch&direction=outgoing` |
| Tienda | Por recibir | `toReceive` | `status=in_transit&direction=incoming` |
| Tienda | Esperando al cliente | `awaitingPickup` | `awaitingPickup=true` |
| Tienda | Devolver dinero | `pendingRefunds` | `pendingRefund=true` |
| Central | Avisos por atender | `replenishmentRequestsPending` | `type=replenishment&fromRequest=true&status=pending_dispatch` |
| Central | Devoluciones por recibir | `returnsToReceive` | `type=central_return&status=in_transit` |
| Central | Por revisar | `pendingReview` | `discrepancyStatus=pending_review` |

Cada contador cuenta exactamente las filas que trae su query (mismo
criterio en el backend).

**2. Un desplegable "Tipo"** (4 opciones + Todos):

| Opción | Query |
|---|---|
| Pedido de cliente | `type=branch_request&forCustomer=true` |
| Pedido para la tienda | `type=branch_request&forCustomer=false` |
| Reposición (incluye los avisos) | `type=replenishment` |
| Devolución | `type=central_return` |

No hay opción aparte para "Envíos de la central": desde el 27/11 todo lo
que manda la central es una **reposición** (ver
[17](17-changelog-2026-11.md)), y un aviso es una reposición en la etapa
"Aviso enviado / por atender / rechazado".

**3. "Más filtros"** (plegado): Estado (`status`), Dirección (`direction`,
solo con sucursal), Desde/Hasta (`from`/`to`); el número (`search`) queda
siempre visible. Con los chips casi no hacen falta.

**Columna de estado = `stageLabel`**, no `status`: "En camino" no dice si
hay que hacer algo; la etapa sí ("Por recibir", "Aviso por atender"), y ya
viene calculada para quien mira. Los botones de cada fila salen de
`allowedActions`.

Boceto de las dos pantallas (tienda y central):
https://claude.ai/artifact/Pw1L8YT4iMLEnekVFCEqH4

**Lo mismo para cajeros y admin**; lo que cambia lo resuelve el backend:

| | MANAGER / CASHIER | ADMIN / SUPERVISOR |
|---|---|---|
| Qué filas ve | solo las de su tienda (origen o destino); su `?branchId` se ignora | todas; con `?branchId` las de esa sucursal (la bodega incluida) |
| Botones | los de `allowedActions` (calculados para su tienda) | los de `allowedActions` (calculados para la central) |
| Filtros útiles | `direction` (Entrantes / Salientes), `awaitingPickup`, `pendingRefund` | selector de sucursal (`branchId`, o `sourceBranchId` + `destinationBranchId`), `fromRequest=true`, `discrepancyStatus=pending_review` |
| Botones "Crear" | Pedido a otra tienda, Aviso de reposición a la central, Devolución a la central | Reposición (manual o Excel) |

- `direction` solo filtra cuando hay una sucursal (la fija del cajero, o el
  `?branchId` del admin). Para "lo que llega a la tienda X" sin `branchId`,
  usá `destinationBranchId`.
- Un pedido para un cliente esperando el pago QR (`pending_payment`) solo lo
  ve la tienda que lo hizo (y el admin): la tienda origen no lo ve hasta que
  se paga.
- Un pedido entre dos tiendas lo **ve** el admin, pero solo puede anularlo,
  darlo por perdido o revisar faltantes: despacharlo y recibirlo son cosas de
  las tiendas (y `allowedActions` ya viene así).
- Ojo con las acciones que dependen del tipo (tabla 4.1): `receive` en una
  devolución va a `returns/:id/receive`, y `attend` (aviso de reposición) es
  distinto de `dispatch` (pedido entre tiendas).

**"Por recibir" en la tienda** (`direction=incoming&status=in_transit`, o
las filas con `stage: "to_receive"`) junta en una sola lista los pedidos de
otras sucursales y **todas las reposiciones de la central** (directas y por
aviso ya atendido); `pending-count.toReceive` las cuenta todas. Todas se
reciben con `POST /branch-transfers/receive/:id`. El selector de ubicación
(`location`: Depósito / Piso) va en las reposiciones de la central y en
pedidos para la tienda — **mandala siempre**, no dependas del valor por
defecto —; un pedido para un cliente no la lleva (ver
[11 §3](11-central-warehouse-and-branch-transfers.md)).
Un aviso de reposición **todavía sin atender** (`pending_dispatch`,
"Aviso enviado") no está en camino, así que no aparece ahí: si se
quiere mostrarla en la misma pantalla como "en espera", es una segunda
consulta (`fromRequest=true&status=pending_dispatch`).
