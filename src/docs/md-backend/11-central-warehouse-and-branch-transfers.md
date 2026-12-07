# Bodega principal, reposiciones a tiendas y pedidos entre sucursales

Tres piezas nuevas que trabajan juntas (más una cuarta, del 23/10: las
**devoluciones** de una tienda a la bodega, `central_return`, ver
[16-central-returns.md](16-central-returns.md)):

1. **Bodega principal**: por donde entra **todo** el stock nuevo.
2. **Reposiciones** (`type: "replenishment"`): la bodega le manda
   mercadería a una tienda — por su cuenta, o porque la tienda se lo
   **avisó** (aviso de reposición, `fromRequest: true`: ver
   [15-replenishments-and-transfer-stages.md](15-replenishments-and-transfer-stages.md)).
3. **Pedidos entre sucursales** (`branch_request`): la tienda A le pide a la
   tienda B. Desde el 24/11 hay **dos clases** (campo `forCustomer`):
   - **para un cliente**: siempre se **cobra al pedir** (anticipo) y lleva los
     datos del cliente; al llegar queda apartado hasta que el cliente lo
     retira con una venta en A, que descuenta el anticipo — ver
     [13-prepaid-branch-requests.md](13-prepaid-branch-requests.md);
   - **para la tienda**: A pide stock para sí misma, **sin cobro ni
     cliente**; al llegar queda libre para la venta.

Las reposiciones, los pedidos y las devoluciones son el mismo recurso: `/branch-transfers` (un
"traslado"). **No confundir** con `/stock-transfers`, que mueve stock
depósito ↔ piso **dentro** de una misma sucursal (ver
[06-inventory-and-warehouse.md](06-inventory-and-warehouse.md)).

Todas las rutas van bajo `/api` (omitido acá). Confirmá los shapes exactos en
Swagger (`/api/docs`, tags *Branch Transfers* y *Central Warehouse*).

---

## 0. Resumen en una página

Si es la primera vez, leé esto; el resto del documento (y
[13](13-prepaid-branch-requests.md), [15](15-replenishments-and-transfer-stages.md),
[16](16-central-returns.md)) es el detalle.

### Los 5 tipos de traslado

| En pantalla | Cómo viene | Quién lo crea | Se recibe en | Detalle |
|---|---|---|---|---|
| **Pedido para un cliente** | `type: "branch_request"`, `forCustomer: true` | tienda A (M/C), con cobro | piso de A, apartado para el cliente | §5, [13](13-prepaid-branch-requests.md) |
| **Pedido para la tienda** | `type: "branch_request"`, `forCustomer: false` | tienda A (M/C), sin cobro ni cliente | piso o depósito de A (elige A) | §5 |
| **Reposición directa** | `type: "replenishment"`, `fromRequest: false` | central (A/S) | depósito o piso de la tienda (elige la tienda) | §2 |
| **Aviso de reposición** → reposición | `type: "replenishment"`, `fromRequest: true` | la tienda avisa (M/C), la central lo atiende (A/S) | depósito o piso de la tienda (elige la tienda) | [15](15-replenishments-and-transfer-stages.md) §1 |
| **Devolución a la central** | `type: "central_return"` | tienda (M/C) | depósito de la central (A/S la recibe) | [16](16-central-returns.md) |

**Reposición** es todo lo que manda la central; lo que la tienda le pide a
la central es un **aviso de reposición** (`fromRequest: true` mientras
espera), y lo que una tienda le pide a otra es un **pedido**. ("Envío" ya no
se usa: desde el 27/11 es "reposición".)

### Regla de oro: no calcules estados ni botones

Cada traslado (listado, detalle y respuesta de cada acción) trae:

- `stageLabel` → el texto de la etapa ("Por despachar", "En camino", "Esperando al cliente"…);
- `allowedActions` → los botones que puede usar **quien mira** ahora;
- `pendingReview` → badge "Por revisar";
- `forCustomer` → "Para un cliente" / "Para la tienda".

Dibujá eso y nada más. Si una acción falla con `409`/`400`, recargá: la
pantalla quedó vieja.

### Cada botón → su endpoint

| Acción | Endpoint |
|---|---|
| `dispatch` | `POST /branch-transfers/dispatch/:id` (pedido) |
| `attend` | `POST /branch-transfers/replenishment-requests/:id/attend` (aviso de reposición) |
| `receive` | `POST /branch-transfers/receive/:id` — devolución a la central: `POST /branch-transfers/returns/:id/receive` |
| `cancel` | `POST /branch-transfers/cancel/:id` |
| `markLost` | `POST /branch-transfers/mark-lost/:id` |
| `review` | `POST /branch-transfers/review/:id` |
| `refund` | `POST /branch-transfers/requests/:id/refund` |
| `generateQr` | `POST /payments/generate-qr/request/:id` |
| `pickupInPos` | abrir el POS con `branchTransferId` (venta de retiro) |
| `markNotPickedUp` | `POST /branch-transfers/pickup/:id` `{ status: "not_picked_up", note }` |
| `addVariants` / `removeVariant` | `POST /branch-transfers/replenishment-requests` / `DELETE /branch-transfers/replenishment-requests/:id/items/:itemId` |

Al **recibir**: mandá siempre `location` (Depósito / Piso) en las
reposiciones de la central y en pedidos para la tienda; nunca en un pedido
para un cliente (§3).

### Qué ve cada rol (misma pantalla para los dos)

| | Cajero / encargado | Admin / supervisor |
|---|---|---|
| Filas | solo las de su tienda (origen o destino) | todas, o las de `?branchId` (bodega incluida) |
| Botones | `allowedActions`, calculados para su tienda | `allowedActions`, calculados para la central |
| Crea | pedidos (para un cliente / para la tienda), avisos de reposición, devoluciones | reposiciones (a mano o con Excel) |
| Filtros útiles | `direction`, `awaitingPickup`, `pendingRefund`, `forCustomer` | `branchId`, `sourceBranchId`/`destinationBranchId`, `fromRequest`, `discrepancyStatus=pending_review` |

Listado: `GET /branch-transfers` (todos los filtros en §6). Badges:
`GET /branch-transfers/pending-count`. Pantalla recomendada: **una sola
vista** para todo, con chips "Por hacer" por rol + un desplegable "Tipo",
ver [15 §6](15-replenishments-and-transfer-stages.md).

---

## 1. Bodega principal

### Qué es

Internamente es una `Branch` especial (`type: "central_warehouse"`). El backend
la crea sola al arrancar (vacía, con el nombre "Bodega principal"). Hay
**exactamente una**.

- **Solo tiene depósito** (`warehouse`), nunca piso de venta.
- **No vende**, no abre caja, no tiene usuarios asignados, no factura.
- **No aparece** en `GET /branches`, `GET /web-page/branches` ni en la
  disponibilidad por sucursal. `GET /branches/:id` con su id da `404`.
- No se borra ni se desactiva. Lo único editable es el nombre.

### Endpoints

```
GET   /central-warehouse                  (ADMIN, SUPERVISOR) → { id, name }
PATCH /central-warehouse { "name": "..." } (ADMIN, SUPERVISOR) → { id, name }
```

El front pide el `id` una vez (por ejemplo al entrar al panel) y lo usa como
`?branchId=` en los endpoints de stock que la aceptan:

| Endpoint | Con `?branchId=<bodega>` |
|---|---|
| `GET /variants`, `GET /variants/products`, `GET /variants/:id`, `GET /variants/stock/:id` | ✅ ver su stock (`/variants/products` pagina por producto: es el listado de la bodega) |
| `GET /variants/:id/movements` | ✅ kardex de la bodega |
| `POST /variants/subtractstock` | ✅ baja en la bodega (solo `location: "warehouse"`, o sin `location`) |
| `GET /variants/dashboard/lowStock`, `GET /variants/export/exel`, `/export/stock-critico`, `/export/transactions/exel` | ✅ |
| `GET /branch-transfers`, `GET /branch-transfers/pending-count` | ✅ reposiciones que salen de la bodega |
| **Cualquier otro endpoint con `?branchId=`** (órdenes, caja, `/stock-transfers`, `positive-adjustment`, bestsellers, total-sales…) | ❌ `403 "La bodega principal no opera como sucursal: esta acción no está disponible para ella"` |

En la bodega, `availableStock` (vendible) es **siempre 0**: su stock es
`warehouseStock`.

Todas las vistas de stock por variante (`/variants`, `/products/:id`,
`/outfits/:id`) traen el stock de la bodega en `centralWarehouseStock`,
filtren o no por sucursal. En la vista general sin sucursal
(`/products/:id`, `/outfits/:id`), `warehouseStock` es solo el de los
depósitos de las tiendas (ver [06](06-inventory-and-warehouse.md) "Vista
general").

### Cómo entra el stock ahora

**Todo ingreso va al depósito de la bodega principal**, sin excepción:

```
POST /variants                (ADMIN, SUPERVISOR)  stock inicial de las tallas → bodega principal
PATCH /variants/:id            (ADMIN, SUPERVISOR)  tallas nuevas → bodega principal
POST /variants/addstock        (ADMIN, SUPERVISOR)  { variantId, quantity } → bodega principal
```

- El `branchId` del body de `POST /variants` quedó **deprecado e ignorado**
  (se acepta para no romper, pero no hace nada).
- `addstock` **ya no admite MANAGER** (`403`) y **ignora `?branchId=`**.
- Para que una tienda tenga stock: ingreso a la bodega → **reposición** a la
  tienda (sección 2) → la tienda lo **recibe** en su depósito → lo pasa al
  piso con `/stock-transfers`.

**Única excepción — sobrante en una tienda** (un conteo encontró más de lo
que figura):

```
POST /variants/positive-adjustment?branchId=<tienda>   (ADMIN, SUPERVISOR)
{ "variantId": 1, "quantity": 2, "location": "sales_floor" | "warehouse", "note": "Sobrante conteo fin de mes" }
```

`note` obligatoria (un texto de solo espacios da `400`). Con la bodega como
`branchId` → `403` (ahí se usa `addstock`). En el kardex sale como `ajuste`
con cantidad positiva.

---

## 2. Reposiciones: de la bodega a una tienda (`replenishment`)

### Flujo

```
ADMIN/SUPERVISOR                      TIENDA DESTINO (MANAGER/CASHIER)
POST /branch-transfers/replenishments
  → status "in_transit"
  → sale del depósito de la bodega
                                       ve "por recibir" en pending-count
                                       POST /branch-transfers/receive/:id
                                         → status "received"
                                         → entra a SU DEPÓSITO (por defecto)
                                           o directo al PISO con "location": "sales_floor"
                                       POST /stock-transfers (warehouse_to_floor) si entró al depósito
```

Mientras está `in_transit` el stock **no está en ninguna sucursal** (la tienda
lo ve como `inTransitStock` / `inTransit`).

Esto es la reposición que la central manda **por su cuenta** (directa). Si
la tienda **avisa** (aviso de reposición), nace `pending_dispatch` sin
cantidades y la central lo atiende después: ver [15](15-replenishments-and-transfer-stages.md) §1.

### Crear la reposición

```
POST /branch-transfers/replenishments          (ADMIN, SUPERVISOR)
{
  "destinationBranchId": 2,
  "items": [ { "variantId": 10, "quantity": 5 }, { "variantId": 11, "quantity": 3 } ],
  "note?": "Reposición de temporada"
}
→ 201 BranchTransfer (status "in_transit")
```

Errores:
- `404 Sucursal destino ID N no encontrada o inactiva` (incluye mandar la bodega como destino).
- `400 Stock insuficiente en la bodega principal para la variante N: disponible D, solicitado Q` — no se hace parcial.
- `400 La variante N está repetida: va una sola vez con la cantidad total`.

### Crear la reposición con un Excel (ADMIN, SUPERVISOR)

Una tienda por archivo. El resultado es la **misma reposición** que la de arriba:
nace `in_transit`, la tienda la recibe con `receive` y los faltantes van a
revisión. El Excel solo arma las líneas.

```
GET  /branch-transfers/replenishments/import/template?destinationBranchId=2
→ plantilla-reposicion-stock.xlsx: una fila por variante
  | ID variante | Producto | Color | Talla | Stock bodega principal | Stock <tienda> | En camino a <tienda> | Pedido por la tienda | Cantidad a enviar |
  "Stock bodega principal" = lo que se puede enviar (depósito físico de la central)
  "Stock <tienda>"         = depósito + piso de la tienda destino
  "En camino a <tienda>"   = ya despachado hacia la tienda y sin recibir (cualquier traslado in_transit)
  "Pedido por la tienda"   = "Sí" si la variante está en un aviso de reposición de la tienda sin atender
                             (mejor atender el aviso: POST /branch-transfers/replenishment-requests/:id/attend, doc 15 §1)
  Las cuatro son referencia, para no mandar dos veces lo mismo.
  Encabezado en la fila 1 y en bloques, igual que la plantilla de ingreso: franja por categoría › subcategoría, título por
  producto y sus variantes por color y talla. Franjas y títulos no tienen ID: se ignoran al subir.

POST /branch-transfers/replenishments/import?destinationBranchId=2&dryRun=true|false
multipart/form-data: file (.xlsx, máx. 5 MB), note? (texto)
```

- Mismas reglas que el ingreso por Excel ([06](06-inventory-and-warehouse.md),
  "Ingreso masivo por Excel"): se leen `ID variante` y **`Cantidad a enviar`**
  por encabezado, vacía o 0 = no va, las filas repetidas se suman (aviso en
  `warnings`), **todo o nada**.
- Una plantilla de **ingreso** (columna "Cantidad a ingresar") subida acá se
  rechaza (`400`), y al revés también: no se puede mover stock con el archivo
  equivocado.
- **Además** se valida el stock de la bodega para **todas** las líneas a la
  vez: el `400` lista todas las que no alcanzan (la reposición manual corta en la
  primera).
- `dryRun=true`: vista previa, no crea nada. Con `dryRun=false` (u omitido)
  crea la reposición; sin `note` queda `"Reposición importada desde Excel"`.
- ⚠️ `dryRun` acepta **solo `true` o `false`**: otro valor (`1`, `TRUE`,
  vacío…) es un `400`, nunca una reposición real. `?branchId=` se ignora (el
  destino es siempre `destinationBranchId`).
- **Máximo 300 variantes con cantidad por archivo** (mientras se crea la reposición
  esas variantes quedan bloqueadas y ninguna tienda puede venderlas; una
  reposición más grande se divide en varios archivos).
- ⚠️ Subir dos veces el mismo archivo (o un doble clic en "Confirmar") crea
  **dos reposiciones**: el backend no detecta archivos repetidos. En el front:
  deshabilitar "Confirmar" mientras la request está en curso y, tras crear la
  reposición, ir directo a su detalle (`transfer.id`) en vez de dejar la pantalla
  de subida lista para reenviar. Si se mandó de más, se anula la reposición en
  camino (`POST /branch-transfers/cancel/:id`).
- Si entre la vista previa y la confirmación alguien despachó y ya no
  alcanza, la confirmación da el `400 Stock insuficiente…` normal (de una
  línea).

Respuesta `201`:

```json
{
  "dryRun": false,
  "destination": { "id": 2, "name": "Zarga" },
  "totalUnits": 7,
  "lines": [
    { "rows": [2], "variantId": 10, "product": "Polera", "color": "Azul", "size": "M", "quantity": 4, "available": 5 },
    { "rows": [3], "variantId": 11, "product": "Polera", "color": "Azul", "size": "L", "quantity": 3, "available": 20 }
  ],
  "warnings": [],
  "transfer": { "id": 45, "status": "in_transit", "...": "el BranchTransfer completo, como POST /replenishments" }
}
```

Con `dryRun=true`, `transfer` es `null`. `available` = stock de la bodega al
validar.

Errores (`400` salvo indicación):

| Caso | Respuesta |
|---|---|
| Filas con errores o sin stock | `{ "statusCode": 400, "message": "El archivo tiene errores: no se envió nada", "errors": [{ "row": 2, "message": "Stock insuficiente en la bodega principal para la variante 10 (filas 2, 4): disponible 5, solicitado 6" }, { "row": 7, "message": "La variante 999 no existe" }] }` |
| Tienda inválida o inactiva | `404 Sucursal destino ID N no encontrada o inactiva` (también en la plantilla) |
| Sin archivo / no es `.xlsx` / faltan encabezados | Igual que el ingreso por Excel (el encabezado esperado es "Cantidad a enviar") |
| Ninguna cantidad | `El archivo no tiene cantidades para enviar` |
| Más de 300 variantes | `El archivo tiene N variantes con cantidad: el máximo por reposición es 300. Divídelo en varios archivos` |
| `dryRun` distinto de `true`/`false` | `400` de validación (`dryRun must be a boolean value`) |

### Anular una reposición en camino

```
POST /branch-transfers/cancel/:id  { "note?": "Sucursal equivocada" }   (ADMIN, SUPERVISOR)
```
Solo mientras está `in_transit`. Vuelve al depósito de la bodega todo lo
**despachado** (`dispatchedQuantity`). Una tienda que intenta anular una
reposición recibe `403` (excepción: su propio aviso **pendiente**, ver
[15](15-replenishments-and-transfer-stages.md) §1.5).

### Marcar perdido (no llegó nada)

```
POST /branch-transfers/mark-lost/:id  { "note": "El paquete no llegó" }   (ADMIN, SUPERVISOR)
```
Solo `in_transit`, nota obligatoria. Pasa a `lost`: lo despachado queda como
pérdida (no vuelve a ningún lado). Si después aparece, se registra con un
ingreso o un ajuste positivo.

---

## 3. Recibir (común a reposiciones y pedidos)

```
POST /branch-transfers/receive/:id                 (MANAGER, CASHIER de la tienda destino)
{
  "items": [ { "transferItemId": 31, "quantity": 5 }, { "transferItemId": 32, "quantity": 2 } ],
  "note?": "Vino una menos",
  "location?": "warehouse" | "sales_floor"     // reposiciones de la bodega y pedidos para la tienda (ver abajo)
}
```

- `transferItemId` es el `id` de cada línea (`items[].id` del traslado), **no**
  el `variantId`.
- Hay que mandar **todas las líneas que salieron** (`dispatchedQuantity > 0`),
  una vez cada una. Faltante → `400 Faltan las líneas: 31, 32`.
- `quantity` va de `0` a lo despachado. Más → `400 Línea N: se recibieron X pero se despacharon Y`.
- Si llegó menos de lo despachado: **nota obligatoria**
  (`400 Llegó menos de lo despachado: la nota es obligatoria`) y el traslado
  queda **"por revisar"** (`discrepancyStatus: "pending_review"`).
- Se recibe **una sola vez**. Otra vez → `409 No se puede recibir: el traslado #N ya fue recibido`.
- A dónde entra:
  - reposición de la central (directa o por aviso) → lo elige la tienda con
    `location`, **todo junto a un mismo lugar**: sin `location` (o
    `"warehouse"`) al **depósito**; con `"sales_floor"` directo al **piso**,
    vendible en el acto. Para repartir (parte al piso, parte al depósito),
    recibí todo en un lugar y mové el resto con `/stock-transfers`. El
    traslado guarda `receivedLocation`.
  - pedido para la tienda (`branch_request` con `forCustomer: false`,
    desde el 24/11) → también la elige la tienda con `location`, todo junto:
    sin `location` (o `"sales_floor"`) al **piso** — como siempre —; con
    `"warehouse"` al **depósito**. Guarda `receivedLocation`.
  - pedido para un cliente (`forCustomer: true`) → siempre al **piso** de la
    tienda, donde queda apartado para el cliente. Mandar `location` →
    `400 Un pedido para un cliente entra siempre al piso: no se elige la ubicación`.
- **Regla para el front: mandá siempre `location`** cuando el traslado la
  acepta, elegida en un selector (Depósito / Piso) que se muestra si
  `type === "replenishment"` o (`type === "branch_request"` y
  `forCustomer === false`). Preseleccioná lo habitual (depósito para reposiciones
  de la central, piso para pedidos para la tienda), pero **no dependas del
  valor por defecto del backend**: es distinto según el tipo y es fácil
  equivocarse. En un pedido para un cliente no la mandes.
- Otra sucursal que intente recibirlo → `404`.

---

## 4. Faltantes: revisión (ADMIN, SUPERVISOR)

Un traslado queda `discrepancyStatus: "pending_review"` cuando:
- la tienda recibió menos de lo despachado, o
- en un pedido, la tienda origen no encontró todo lo pedido (ver 5.3).

Se revisa **recién cuando el traslado está cerrado** (`received`, `not_found`
o `lost`). Antes → `409 El traslado #N todavía está en curso: los faltantes se revisan cuando se recibe`.
El contador `pendingReview` y el filtro `discrepancyStatus=pending_review`
**ya solo muestran los revisables**.

```
POST /branch-transfers/review/:id
{
  "items": [ { "transferItemId": 31, "outcome": "lost" | "found_at_destination" | "found_at_origin" } ],
  "note": "Apareció en el depósito de la tienda"
}
```

| `outcome` | Qué pasa con el faltante de esa línea |
|---|---|
| `lost` | Queda como pérdida. No mueve stock. |
| `found_at_destination` | Suma en la tienda destino, **donde se recibió**: `receivedLocation` (reposición de la bodega o pedido para la tienda); si es `null`, la de siempre — pedido para un cliente o pedido viejo: el **piso**; reposición vieja: el **depósito**. No se permite si la línea tiene unidades que **nunca salieron** del origen (`400 ... nunca salieron del origen, no pueden aparecer en el destino`). |
| `found_at_origin` | Vuelve a donde salió: depósito de la bodega (reposición); en un pedido, a la tienda origen — primero a su **depósito** (hasta `fromWarehouse`) y el resto a su **piso**. |

- Cada línea se revisa **una sola vez**. Podés revisar algunas ahora y otras
  después; cuando no queda ninguna, el traslado pasa a `reviewed`.
- `note` obligatoria.
- Sin faltantes pendientes → `409 El traslado #N no tiene faltantes por revisar`.
- En un traslado `lost`, lo despachado ya se dio por perdido: solo queda por
  revisar lo que no se encontró (si hubo).
- **Pedido que todavía espera a su cliente** (`received`, dentro de
  `pickupDeadline`, sin venta de retiro vigente ni "no retirado"):
  `found_at_destination` **devuelve la prenda al pedido** — sube
  `receivedQuantity` de la línea, queda **apartada** para el cliente y el
  pedido vuelve a "pedidos recibidos" (aunque hubiera llegado con 0). Si es
  **cobrado**, baja `refundOwed` y en la venta de retiro sale al precio
  congelado (ver 13 §5.1). Excepción: si al cliente **ya se le devolvió** la
  plata de esa prenda, queda como stock de la tienda. Si el pedido ya no
  espera (retirado, vencido, "no retirado"), también queda como stock de la
  tienda.
  ⚠️ Esa línea deja de mostrar el faltante (`receivedQuantity` ya lo
  incluye): queda `reviewOutcome: "found_at_destination"`.

---

## 5. Pedidos entre sucursales (`branch_request`)

### 5.1 La idea

La tienda A no tiene la prenda; la tienda B sí. A **pide** en nombre de un
cliente → B **despacha** → A **recibe** → el cliente viene y A le hace una
**venta normal** (su caja, su factura), enlazada al pedido.

- El pedido **no es una venta** ni tiene factura propia: la factura sale de
  la venta de retiro.
- **Cobrar al pedir es opcional.** Sin cobro (lo que describe este doc), no
  hay plata de por medio hasta el retiro. Con cobro (anticipo, devoluciones,
  QR, plazo con pérdida del anticipo) ver
  [13-prepaid-branch-requests.md](13-prepaid-branch-requests.md).
- Se le pide a B **lo que tiene en depósito y en piso**: el pedido saca
  **primero del depósito** de B y lo que falta, de su piso (así el piso
  queda para las ventas de B). Cada línea dice cuánto sale de cada lugar
  (`items[].warehouseQuantity` = del depósito; el resto, del piso).
- Desde que A pide, la prenda **deja de estar disponible en B** (sale en el
  momento; con cobro por QR, queda apartada — en el depósito y/o el piso —
  mientras se paga).
- Cuando llega a A queda **reservada para ese cliente** unos días (ver 5.5):
  no se le puede vender a otro.

### 5.2 Ver dónde hay stock (para pedir)

```
GET /variants/branch-stock/:variantId              (ADMIN, SUPERVISOR, MANAGER, CASHIER)
→ [
    {
      "branch": { "id": 3, "name": "Tienda Sur" },
      "salesFloor": 7,          // piso (físico)
      "warehouse": 2,           // depósito (físico)
      "reserved": 1,            // apartado en el piso por ventas en curso
      "heldForRequests": 0,     // apartado en el piso por pedidos: los que esperan a su cliente
                                //   acá, y la parte del piso de pedidos a esta tienda que esperan el pago QR
      "heldInWarehouse": 0,     // apartado en el depósito: ventas web en curso y la parte del
                                //   depósito de pedidos a esta tienda que esperan el pago QR
      "availableSalesFloor": 6, // piso − reserved − heldForRequests
      "availableWarehouse": 2,  // depósito − heldInWarehouse
      "availableToRequest": 8,  // lo que se puede pedir: availableWarehouse + availableSalesFloor
      "inTransit": 0            // en camino hacia esa tienda
    }, ...
  ]

GET /variants/branch-stock/product-color/:id       (mismos roles) — todas las tallas de un color
→ [ { "variantId": 10, "size": { "id", "name" }, "branches": [ ...igual que arriba ] }, ... ]
```

Lista todas las **tiendas activas** (sin la bodega), **incluida la propia**:
ocultala en la UI de "pedir a otra sucursal". Se puede pedir hasta
`availableToRequest` (depósito + piso disponibles de B, el mismo cálculo
que valida el backend al crear el pedido). **No** sumes `salesFloor +
warehouse`: eso incluye lo reservado por ventas en curso y pedidos.

Con `?branchId=` (opcional, ambos endpoints) devuelve solo esa tienda, en la
misma forma de lista (un elemento, o `[]` si no es una tienda activa).
Cualquier rol puede pasar cualquier tienda — no se fuerza la propia.

### 5.3 Flujo completo

Hay **dos clases de pedido**, y las decide `paymentType`:

| Clase | Cuándo | Body | Al recibirlo |
|---|---|---|---|
| **Para un cliente** | A pide una prenda que un cliente quiere | **con** `paymentType` + `expectedTotal` + `customerName`, `customerPhone`, `customerCi` (los tres obligatorios). Se cobra el anticipo al pedir (ver [13](13-prepaid-branch-requests.md)) | Queda **apartado** para el cliente hasta `pickupDeadline` y figura en "pedidos recibidos" |
| **Pedido para la tienda** | A pide stock para su tienda, sin cliente | **sin** `paymentType` y **sin** datos del cliente (mandar alguno → `400`) | Entra **libre para la venta** al piso de A, o a su depósito si lo elige al recibir (`location`, ver 3): sin plazo, sin apartado, no figura en "pedidos recibidos" |

No existe el pedido para un cliente sin cobro. En la respuesta, el campo
**`forCustomer`** dice de qué clase es (`true` = para un cliente).

```
TIENDA A (pide)                          TIENDA B (origen)
POST /branch-transfers/requests
  → "pending_dispatch"
  → sale de B (depósito primero, después piso)
                                          ve "por despachar" (toDispatch)
                                          POST /branch-transfers/dispatch/:id
                                            → "in_transit"   (salió algo)
                                            → "not_found"    (no encontró nada)
ve "por recibir" (toReceive)
POST /branch-transfers/receive/:id
  → "received"
     · para un cliente: entra al PISO de A, apartado para él
     · para la tienda: al piso o al depósito (elige A), libre para la venta
       (fin del flujo)
ve "pedidos recibidos" (awaitingPickup)       ← solo para un cliente
avisa al cliente
el cliente viene → venta normal en A
  con branchTransferId → "retirado"
```

**Pedir** (MANAGER, CASHIER de A — la tienda que pide es la del usuario):
```
// Pedido para la tienda
POST /branch-transfers/requests
{
  "sourceBranchId": 3,
  "items": [ { "variantId": 10, "quantity": 1 } ],
  "note?": "Para reponer el piso"
}

// Para un cliente (cobrado → ver 13)
POST /branch-transfers/requests
{
  "sourceBranchId": 3,
  "items": [ { "variantId": 10, "quantity": 1 } ],
  "paymentType": "cash" | "card" | "qr",
  "expectedTotal": 850,
  "customerName": "María Pérez",
  "customerPhone": "70012345",
  "customerCi": "1234567",
  "note?": "Pasa a retirar el sábado"
}
→ 201 BranchTransfer (status "pending_dispatch"; "pending_payment" si se cobra por QR)
```
- En un pedido para la tienda **no mandes** los campos del cliente: ni vacíos (`""`)
  ni con texto. Omitirlos o mandarlos en `null` es lo mismo.
- Puede llevar **varias prendas** y varias unidades de cada una, todas de la
  misma tienda B.

Errores: `400 No se puede pedir a la propia sucursal` ·
`404 Sucursal ID N no encontrada o inactiva` (incluye la bodega) ·
`400 Stock insuficiente en <B> (depósito + piso) para la variante N: disponible D, solicitado Q` ·
`400` variante repetida · `400 customerName should not be empty` (con cobro, vacío o solo espacios) ·
`400 customerName: los datos del cliente solo van en un pedido para un cliente (con paymentType); un pedido para la tienda no lleva cliente`
(lo mismo con `customerPhone` / `customerCi`).

**Formulario sugerido**: un selector "¿Es para un cliente?". Si la respuesta
es no, ocultar y no enviar los datos del cliente ni el cobro.

**Despachar** (MANAGER, CASHIER de B). B **acepta el pedido al despacharlo**:
```
POST /branch-transfers/dispatch/:id
{}                                                   → sale todo lo pedido
{ "items": [ { "transferItemId": 40, "quantity": 0 } ], "note": "No estaba en el piso" }
                                                     → parcial / nada
```
- Una línea que no mandás en `items` sale completa.
- `quantity` de `0` a lo pedido.
- Si falta algo: **nota obligatoria**; queda como faltante de B "por revisar".
- Si no sale nada: `status: "not_found"` → A tiene que avisarle al cliente.
- **No mueve stock** (el stock ya salió de B al pedir).
- **Qué buscar y dónde**: cada línea trae `fromWarehouse` y
  `fromSalesFloor` ya resueltos. En la pantalla de B, por línea: "Sacar
  `fromWarehouse` del depósito y `fromSalesFloor` del piso" (un pedido de
  antes del cambio viene con todo en `fromSalesFloor`). No los calcules con
  `warehouseQuantity`. En las reposiciones de la central vienen `null`.
- Si A lo anuló mientras tanto → `409 No se puede despachar: el traslado #N fue anulado`.
  **Proceso**: B marca "despachado" en el sistema **antes** de entregar la
  prenda al transporte; si da 409, no la manda.
- Otra tienda que intente despacharlo → `404 Pedido #N no encontrado`.

**Recibir**: igual que en la sección 3. Un pedido para un cliente entra al
**piso** de A; un pedido para la tienda, donde elija A (`location`, por defecto piso).

**Anular** (solo **antes** del despacho: `pending_payment` o `pending_dispatch`):
```
POST /branch-transfers/cancel/:id  { "note?": "El cliente ya no lo quiere" }
```
- MANAGER/CASHIER: solo la **tienda que pidió** (A). B no anula: si no la
  encuentra, la marca al despachar (`403` si lo intenta).
- ADMIN/SUPERVISOR: cualquiera.
- La prenda vuelve a B, a donde salió (depósito y/o piso). Ya despachado → `409 ... ya fue despachado`:
  una vez despachado, llega a A igual.
- Si el pedido se cobró, al anularlo **se debe devolver todo** (ver 13 §5).

### 5.4 Vender el pedido (retiro) — integración con el POS

Solo para pedidos **para un cliente** (cobrados). Un pedido para la tienda no se
retira: sus prendas se venden como cualquier otra, sin `branchTransferId`.

Cuando el cliente viene a buscarlo, A le hace una **venta normal** y le avisa
al backend qué pedido se lleva:

1. **Detectar** que el carrito tiene una prenda de un pedido que espera:
   ```
   GET /branch-transfers?awaitingPickup=true&variantIds=10,15
   ```
   (con las `variantId` del carrito). Si devuelve algo, preguntá
   **"¿Es el pedido #N de <customerName>?"**.
2. Si confirma, mandá `branchTransferId` en **el reprice y en la venta**:
   ```
   POST /orders/reprice   { "items": "<jwt>", "type": "in_store", "branchId": <A>, "branchTransferId": 15 }
   POST /orders/in-store  { "items": "<jwt>", "payment_type": "cash", "billing": {...}, "branchTransferId": 15 }
   ```
   El resto del flujo de venta (confirmar, facturar, caja) no cambia.
3. El backend marca el pedido `pickupStatus: "picked_up"` con
   `pickupOrderId` = la venta, y usa la unidad reservada.

**Por qué importa**: la unidad reservada **no cuenta como disponible**. Si el
cajero no enlaza el pedido, el reprice y la venta fallan por falta de stock.
Como respaldo, el error lo dice:
`400 Insufficient stock for variants: [10] (variante 10 reservada para el pedido #15)`.
Mostrá ese mensaje tal cual: le indica al cajero qué pedido enlazar.

**Requisito de UX**: el POS tiene que dejar agregar al carrito una prenda con
disponible 0 **cuando hay un pedido esperándola** (si no, el cajero nunca
llega al paso de enlazarlo).

Errores al enlazar (`POST /orders/in-store` con `branchTransferId`):
| Error | Cuándo |
|---|---|
| `404 Pedido #N no encontrado en esta sucursal` | no existe, no es un pedido, o no llegó a esta tienda |
| `409 El pedido #N es un pedido para la tienda (sin cobro): no se retira, sus prendas se venden como cualquier otra` | es un pedido para la tienda: vender sin `branchTransferId` |
| `409 El pedido #N no está recibido en esta sucursal` | todavía no se recibió |
| `409 El pedido #N ya se retiró con la venta #M` | ya está enlazado a una venta vigente (`#M` = el número de la venta, también si se editó) |
| `409 El pedido #N ya se marcó como no retirado` | se marcó "no retirado" (no se puede re-enlazar) |
| `409 El plazo de retiro del pedido #N venció: el anticipo se perdió…` | pasó `pickupDeadline` (ver 13 §7) |
| `400 La venta no incluye ninguna prenda del pedido #N` | el carrito no tiene ninguna de sus prendas |

- La venta va con el precio congelado, descuenta el anticipo y tiene que
  llevar todas las prendas pagadas (ver 13 §6).
- **Retiro parcial no existe**: enlazar marca el pedido entero como retirado.
- "Retirado" vale **mientras la venta siga vigente**. Si esa venta se cancela
  o vence sin pagar, el pedido **vuelve a "esperando"** (y a su reserva, si
  sigue en plazo) y se puede enlazar a otra venta. Ojo: en ese caso
  `pickupStatus` sigue diciendo `"picked_up"`; para saber si está vigente,
  mirá el estado de la venta `pickupOrderId` o si aparece en
  `awaitingPickup=true`.
- Editar la venta (`cancel-for-edit` + `PATCH`) **no** libera el pedido: la
  edición cuenta como la misma venta. En un pedido cobrado, el anticipo pasa a
  la venta nueva.

**"No retirado"** (MANAGER, CASHIER de A), cuando el cliente avisa que no
viene:
```
POST /branch-transfers/pickup/:id
{ "status": "not_picked_up", "note": "Avisó que ya no lo quiere" }
```
- Libera el apartado y el cliente **pierde el anticipo**: la `note` es
  **obligatoria** (vacía o solo espacios → `400`).
- `status` solo acepta `"not_picked_up"`. **No hay "retirado" a mano**: el
  retiro lo marca la venta con `branchTransferId`.
- Mismos `404`/`409` que al enlazar (un pedido para la tienda → `409`; vencido el
  plazo → `409`, ya se perdió solo).
- No mueve stock.

### 5.5 Plazo de reserva y retiro

Un solo valor de **configuración** que edita ADMIN/SUPERVISOR desde el admin
(`GET/PATCH /settings`, ver
[13-prepaid-branch-requests.md](13-prepaid-branch-requests.md) §2):

| Configuración | Controla | En la respuesta |
|---|---|---|
| `branchRequestPickupDays` | Cuánto tiempo un pedido **para un cliente** queda **apartado** y figura en **"pedidos recibidos"** esperando al cliente. Pasado ese plazo sin retiro cuenta como **no retirado**, el cliente pierde el anticipo y la prenda vuelve a la venta. | `pickupDeadline` y `holdUntil` (las dos con la misma fecha) |

- Las fechas se **fijan en el pedido al recibirlo**: cambiar la configuración
  solo afecta a los pedidos que se reciban después.
- Vencen al **fin del día en Bolivia** (23:59), contando el día de recepción
  como día 0: recibido el lunes con 3 días → vence el jueves a las 23:59.
- Un pedido **para la tienda** recibido trae `pickupDeadline: null` y
  `holdUntil: null`: no espera a nadie.
- **No calcules los plazos en el front**: usá `pickupDeadline` de la
  respuesta.

Estado de un pedido **para un cliente** con `status: "received"` (o usá
directamente `stage`/`stageLabel`, ver
[15](15-replenishments-and-transfer-stages.md) §4.4):
| Condición | Mostrar |
|---|---|
| `pickupStatus: null` y ahora < `pickupDeadline` | Esperando al cliente (apartado hasta `pickupDeadline`) |
| `pickupStatus: null` y ahora ≥ `pickupDeadline` | No retirado (venció el plazo, perdió el anticipo) |
| `pickupStatus: "picked_up"` | Retirado con la venta `#(pickupOrder.inherited_id ?? pickupOrderId)` (ver la salvedad de 5.4). Si la venta se editó, `pickupOrderId` es la réplica y su número es el de la original |
| `pickupStatus: "not_picked_up"` | No retirado (marcado) |

Un pedido para la tienda recibido se muestra simplemente como **Recibido**.

> Pedidos sin cobro viejos (de antes del 24/11) que tenían datos del
> cliente: al desplegar pasan a ser pedidos para la tienda (sin plazo ni apartado). Sus
> datos del cliente y su `pickupStatus` quedan como historia.

### 5.6 Estadística de retiro (ADMIN, SUPERVISOR)

Cuenta solo los pedidos **para un cliente** (cobrados): cuántos se
retiraron y cuántos perdieron el anticipo (`notPickedUp`). Los pedidos para la
tienda no cuentan.

```
GET /branch-transfers/pickup-stats?from=2026-10-01&to=2026-10-31     (fechas de recepción, ambas incluidas)
→ [
    {
      "sourceBranch": { "id": 3, "name": "Tienda Sur" },
      "destinationBranch": { "id": 2, "name": "Tienda Norte" },
      "received": 12,
      "pickedUp": 9,
      "notPickedUp": 2,          // = notPickedUpMarked + notPickedUpExpired
      "notPickedUpMarked": 1,
      "notPickedUpExpired": 1,
      "waiting": 1               // todavía dentro del plazo
    }, ...
  ]
```

---

## 6. Consultar traslados

### Listado

```
GET /branch-transfers?page=1&limit=10
  &direction=incoming|outgoing
  &status=pending_payment|pending_dispatch|in_transit|not_found|received|lost|cancelled
  &type=replenishment|branch_request|central_return   (central_return = devolución a la bodega, ver 16)
  &discrepancyStatus=pending_review|reviewed
  &awaitingPickup=true
  &pendingRefund=true                         (pedidos cobrados con devolución pendiente, ver 13 §5)
  &fromRequest=true|false                   (solo avisos de reposición / el resto, ver 15 §3)
  &forCustomer=true|false                     (solo pedidos entre sucursales: para un cliente / pedidos para la tienda)
  &variantIds=10,15
  &search=33                                  (buscador por número: "33" o "#33", exacto)
  &branchId=<solo ADMIN/SUPERVISOR>
→ { data: BranchTransfer[], meta: {...} }     (más nuevos primero)
```

- `search` busca **solo por el número del traslado**, exacto: `33` o `#33`
  (el `#` codificado en la URL: `%2333`) devuelve el traslado 33 y nada más.
  Cualquier otro texto (letras, nombres) devuelve la lista vacía. Se combina
  con los demás filtros y respeta la visibilidad: una tienda que busca el
  número de un traslado ajeno no lo encuentra.

- MANAGER/CASHIER ven solo los traslados donde su tienda es origen o destino.
- ADMIN/SUPERVISOR: sin `branchId` ven todos; con `branchId` (la bodega
  incluida), los de esa sucursal.
- `direction` solo aplica con una sucursal: `outgoing` = sale de ella,
  `incoming` = llega a ella.
- `awaitingPickup=true` = pedidos **para un cliente** recibidos **en esta
  tienda** que esperan a su cliente dentro del plazo (con al menos una prenda
  recibida). Los pedidos para la tienda nunca aparecen.
- `forCustomer` implica `type=branch_request`: `true` = pedidos para un
  cliente (cobrados), `false` = pedidos para la tienda. Omitido = todo.
  Ojo: **no confundir con `fromRequest`**, que es el aviso de reposición que una
  tienda le pide a la **bodega central** (ver 15).
- Un pedido en `pending_payment` (cobro QR sin pagar) **solo lo ve la tienda
  que lo hizo**: la tienda origen no lo lista y su detalle le da `404`.

Listas típicas de la tienda:
| Pantalla | Query |
|---|---|
| Por despachar | `direction=outgoing&status=pending_dispatch` |
| Por recibir | `direction=incoming&status=in_transit` |
| Pedidos recibidos | `awaitingPickup=true` |
| Mis pedidos (seguimiento) | `direction=incoming&type=branch_request` |
| Mis pedidos para clientes | `direction=incoming&forCustomer=true` |
| Mis pedidos para la tienda | `direction=incoming&forCustomer=false` |

Listas típicas de ADMIN/SUPERVISOR:
| Pantalla | Query |
|---|---|
| Faltantes por revisar | `discrepancyStatus=pending_review` |
| Avisos por atender | `fromRequest=true&status=pending_dispatch` |
| Reposiciones en camino | `type=replenishment&status=in_transit` |
| Historial de la bodega | `branchId=<bodega>&direction=outgoing` |

### Detalle

```
GET /branch-transfers/:id
```
MANAGER/CASHIER: `404` si su tienda no es origen ni destino.

### Forma de un traslado (detalle y cada ítem del listado)

```jsonc
{
  "id": 15,
  "type": "branch_request",                 // o "replenishment" | "central_return"
  "fromRequest": false,                   // true = salió de un aviso de la tienda (ver 15)
  "status": "received",
  "discrepancyStatus": null,                // "pending_review" | "reviewed" | null
  "note": "Pasa a retirar el sábado",

  // cómo lo ve quien consulta — usá esto para la etiqueta y los botones (ver 15 §4)
  "stage": "awaiting_customer",
  "stageLabel": "Esperando al cliente",
  "allowedActions": ["pickupInPos", "markNotPickedUp"],
  "pendingReview": false,
  "forCustomer": true,                      // pedido para un cliente (cobrado); false = pedido para la tienda u otro tipo de traslado

  "customerName": "María Pérez",            // solo pedidos para un cliente (null en el resto)
  "customerPhone": "70012345",
  "customerCi": "1234567",
  // + campos del cobro (advanceAmount, advancePaidAt, refundOwed, qrIds,
  //   qrExpiresAt, payments, pickupOrder, paymentExpired, refunded,
  //   refundPending, advanceForfeited, y precio congelado en cada ítem):
  //   ver 13 §9
  "sourceBranchId": 3,      "sourceBranch": { "id": 3, "name": "Tienda Sur" },
  "destinationBranchId": 2, "destinationBranch": { "id": 2, "name": "Tienda Norte" },

  // quién y cuándo (actores: { id, name } o null)
  "requestedBy": { "id": 7, "name": "cajeroA" },  "requestedAt": "...",
  "dispatchedBy": {...},  "dispatchedAt": "...",
  "notFoundBy": null,     "notFoundAt": null,  "notFoundNote": null,
  "receivedBy": {...},    "receivedAt": "...", "receiveNote": null,
  "cancelledBy": null,    "cancelledAt": null, "cancelNote": null,
  "lostBy": null,         "lostAt": null,      "lostNote": null,
  "reviewedBy": null,     "reviewedAt": null,

  // retiro (solo pedidos para un cliente)
  "pickupStatus": null,                     // "picked_up" | "not_picked_up" | null
  "pickupOrderId": null,
  "pickupMarkedBy": null, "pickupMarkedAt": null, "pickupNote": null,
  "pickupDeadline": "...",                  // fijado al recibir (5.5); null si no es un pedido para un cliente
  "holdUntil": "...",                       // = pickupDeadline; null si no es un pedido para un cliente

  "items": [
    {
      "id": 40,                             // ← transferItemId para dispatch/receive/review
      "variantId": 10,
      "variant": {
        "id": 10,
        "size": { "id": 2, "name": "M" },
        "productColor": { "id": 5, "product": { "id": 1, "name": "Camisa" }, "color": { "id": 3, "name": "Azul", "code": "#00f" } }
      },
      "quantity": 1,                        // pedido / enviado — ⚠️ null en un aviso de reposición
      "dispatchedQuantity": 1,              // salió del origen (null = todavía no)
      "receivedQuantity": 1,                // llegó (null = todavía no)
      "reviewOutcome": null, "reviewNote": null, "reviewedBy": null, "reviewedAt": null
    }
  ]
}
```

Faltante de una línea = no encontrado (`quantity − dispatchedQuantity`, solo
en pedidos) + perdido en el camino (`dispatchedQuantity − receivedQuantity`).
En una reposición de la central (directa o por aviso) no hay "no encontrado":
lo que la central no mandó nunca salió de la bodega.

### Contador de pendientes (badges)

```
GET /branch-transfers/pending-count?branchId=<solo ADMIN/SUPERVISOR>
→ { "toDispatch": 1, "replenishmentRequestsPending": 0, "toReceive": 2, "inTransit": 0, "returnsToReceive": 0, "pendingReview": 1, "awaitingPickup": 3, "pendingRefunds": 0, "awaitingPayment": 1 }
```

| Campo | Significa (para la sucursal consultada) |
|---|---|
| `toDispatch` | pedidos que **tengo que despachar** (nunca avisos) |
| `replenishmentRequestsPending` | avisos de reposición sin atender: tienda `0`/`1` (la suya); central = cuántas tiendas esperan (ver 15 §3) |
| `toReceive` | traslados en camino **hacia mí** |
| `inTransit` | traslados que **salieron de mí** y siguen en camino |
| `pendingReview` | traslados cerrados con faltantes sin revisar |
| `awaitingPickup` | pedidos recibidos **en mi tienda** esperando a su cliente |
| `pendingRefunds` | pedidos cobrados **de mi tienda** con plata por devolver al cliente (ver 13 §5) |
| `returnsToReceive` | devoluciones a la central en camino (las recibe la central, ver 16) |
| `awaitingPayment` | pedidos por QR **de mi tienda** sin pagar (QR vivo o vencido): generar otro QR o anular |

No hay websockets: **consultalo cada ~30 segundos** y mostralo como badges.
ADMIN/SUPERVISOR sin `branchId` ven los totales de todas las sucursales.
Qué sumar en el badge de cada rol: [15](15-replenishments-and-transfer-stages.md) §3.

---

## 7. Estados

```
replenishment:   in_transit ──receive──▶ received
                        │ ├──cancel──▶ cancelled   (vuelve a la bodega lo despachado)
                        │ └──mark-lost─▶ lost

aviso de           pending_dispatch ──attend (algo > 0)──▶ in_transit ──▶ (igual que replenishment)
reposición           │  └──attend (todo en 0)──▶ not_found   ("Aviso rechazado")
(fromRequest: true)  └──cancel / quitar la última variante──▶ cancelled   (no se movió nada)
branch_request:     pending_dispatch ──dispatch──▶ in_transit ──receive──▶ received
                        │                  │            └──mark-lost──▶ lost
                        │                  └─(nada)──▶ not_found
                        └──cancel──▶ cancelled   (vuelve al piso de B)

con cobro por QR:   pending_payment ──pago QR──▶ pending_dispatch ──▶ (igual que arriba)
                        ├──cancel──▶ cancelled   (no se pagó: nada que devolver)
                        └──pago tardío sin la prenda en B──▶ cancelled   (se devuelve todo)

central_return:     in_transit ──returns/:id/receive──▶ received   (al depósito de la bodega)
(tienda → bodega)       │ ├──cancel──▶ cancelled   (vuelve a la tienda, a donde salió)
                        │ └──mark-lost─▶ lost
```

Actuar en un estado que no corresponde → `409 No se puede <acción>: el traslado #N <ya fue recibido | fue anulado | ...>`.

Para mostrar el estado **no traduzcas `status` a mano**: usá `stageLabel` y
`allowedActions` (dependen también de quién mira, de los plazos y de la
plata). Tablas completas en [15](15-replenishments-and-transfer-stages.md) §4.

---

## 8. Kardex y Excel

Las filas de traslados aparecen en `GET /variants/:id/movements` con estos
`type` (además de `ingreso`, `venta`, `ajuste`, `traspaso`):

| `type` | Dónde aparece | Cantidad |
|---|---|---|
| `reposicion_bodega` | bodega (salida de una reposición) | − |
| `salida_pedido` | tienda B (sale por un pedido) | − |
| `devolucion_bodega` | tienda (sale por una devolución a la bodega, ver [16](16-central-returns.md)) | − |
| `reposicion_anulada` / `pedido_anulado` / `devolucion_anulada` | origen (vuelve al anular) | + |
| `recepcion` | destino (al recibir) | + |
| `aparecio_en_destino` | destino (revisión) | + |
| `aparecio_en_origen` | origen (revisión) | + |

Esas filas traen además `branchTransferId` (número de traslado) y
`counterpartBranch: { id, name }` (la otra sucursal). `ajuste` ahora puede ser
negativo (baja) o positivo (ajuste positivo): distinguilo por el signo de
`quantity`. En el Excel de movimientos las etiquetas son "Reposición desde bodega",
"Salida por pedido", "Devolución a bodega", "Reposición anulada", "Pedido anulado",
"Devolución anulada", "Recepción",
"Apareció en destino", "Apareció en origen", "Baja" y "Ajuste positivo".

---

## 9. Pantallas sugeridas

**ADMIN / SUPERVISOR**
- **Bodega principal**: stock (`GET /variants/products?branchId=<bodega>`,
  paginado por producto), ingresos
  (`addstock`), bajas, renombrar.
- **Nueva reposición**: elegir tienda + prendas con stock de depósito en la bodega
  → `POST /branch-transfers/replenishments`.
- **Traslados**: listado con filtros; acciones anular / marcar perdido sobre
  los `in_transit`.
- **Faltantes por revisar**: `discrepancyStatus=pending_review` → pantalla de
  revisión por línea.
- **Estadística de retiro**: `pickup-stats` por rango de fechas.
- **Ajuste positivo** en una tienda (sobrante de conteo).

**MANAGER / CASHIER**
- **Badges** con `pending-count` cada 30 s.
- **Por recibir**: reposiciones de la central y pedidos de otras
  tiendas juntos; contar lo que llegó por línea → `receive` (nota si falta;
  `location` según §3).
- **Por despachar**: pedidos de otras tiendas → `dispatch` (todo, parcial o
  nada con nota).
- **Pedidos recibidos** (solo pedidos para un cliente): nombre y teléfono
  del cliente, `pickupDeadline`, botón "no retirado" (con motivo).
- **POS**: botón "buscar en otras sucursales" (`branch-stock`) → formulario de
  pedido con **"¿Es para un cliente?"** (sí: cotizar + cobro + datos del
  cliente; no: pedido para la tienda); aviso "¿es el pedido #N?" al armar el
  carrito; `branchTransferId` en reprice y venta.
- **Pedidos cobrados, QR, devoluciones y configuración**: pantallas en
  [13-prepaid-branch-requests.md](13-prepaid-branch-requests.md) §10.

**Organización recomendada**: una sola vista de listado para todos los
traslados y los dos grupos de roles
([15 §6](15-replenishments-and-transfer-stages.md)); la alternativa en dos
menús y las pantallas de avisos de reposición están en
[15 §5](15-replenishments-and-transfer-stages.md).
