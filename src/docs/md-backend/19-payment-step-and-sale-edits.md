# Forma de pago en dos pasos (pagos mixtos) y edición de ventas

Dos cambios del POS que van juntos:

1. **Pagos mixtos.** Una venta en tienda se puede cobrar con varios medios a
   la vez (efectivo + datáfono + QR + gift card). La forma de pago se elige
   **después** de crear la venta, en un paso propio (`PUT /orders/:id/payment`).
2. **Editar una venta cobra la diferencia.** Editar ya no fuerza "todo en
   efectivo" ni ignora la plata. La venta corregida **nunca vale menos** que
   la original y, si vale más, **la diferencia se cobra** con el mismo paso
   de pago.

Por ahora es **solo en tienda**. La web sigue eligiendo un solo medio al
crear la orden ([04](04-cart-checkout-payments.md)), y una edición web que
quede más cara da `409` (§6.6).

## 1. Campos nuevos de la orden

Vienen en todas las respuestas de una orden (`GET /orders`, `GET /orders/:id`,
crear, pagar, confirmar, editar):

| Campo | Qué es |
|---|---|
| `payment_type` | **Puede ser `null`** (venta en tienda que todavía no eligió la forma de pago) o **`mixed`** (cobrada con más de un medio de dinero). Si no, `cash` / `card` / `qr` / `card_online` como antes |
| `paymentMethods` | **Con qué se pagó**, para mostrar: `["cash", "qr", "giftCard"]`. Orden fijo (`cash`, `card`, `card_online`, `qr`, `giftCard`), solo los usados. `[]` = todavía nada (o nada que cobrar) |
| `cashPaid` / `cardPaid` / `qrPaid` | Cuánto se cobró con cada medio. `cardPaid` = datáfono, o tarjeta online si `payment_type` es `card_online`. En una venta editada, `GET /orders`, `GET /orders/:id` y "mis órdenes" traen lo de **toda la venta**; las respuestas de crear, pagar, confirmar y editar traen solo lo de **esa orden** (§6.8) |
| `giftCardApplied` | Lo pagado con gift card ([18](18-gift-cards.md)); en una venta editada, igual que la fila de arriba |
| `pendingEdit` | Solo en `GET /orders` y `GET /orders/:id` (staff): la edición sin cobrar de la venta, o `null` (§6.8) |
| `editableUntil` | Solo en `GET /orders` y `GET /orders/:id` (staff): instante (exclusivo) en que la venta deja de poder editarse o cancelarse (§6.0) |
| `amountDue` | Solo en `GET /orders` y `GET /orders/:id` (staff): lo que falta cobrar de una venta `pending` = `totalPrice − advanceApplied − editCredit` (en una réplica, **la diferencia**: el mismo número que `pendingEdit.amountDue`); `null` si no está `pending`. Usarlo en vez de calcular `totalPrice − editCredit`, que se olvida del anticipo de un pedido |
| `facturaAnulableHasta` | Solo en `GET /orders` y `GET /orders/:id` (staff): plazo del SIN para anular/revertir la `factura` mostrada ([07](07-branches-daily-cash-billing.md) "Factura de una venta editada") |
| `advanceApplied` | Anticipo de un pedido cobrado que la venta retira (ya existía) |
| `editCredit` | Solo en la réplica de una edición: lo ya pagado en la versión anterior (§6) |
| `editedAt` | Solo en la réplica: cuándo se editó (su `createdAt` sigue siendo el de la venta original) |
| `voidedQrIds` | QR de la venta anulados en el banco porque cambió la forma de pago o se canceló la edición. Solo rastro: un QR de esta lista ya no se puede pagar |

**Lo que se cobra en caja** = `totalPrice − advanceApplied − giftCardApplied`
(y en una réplica, además `− editCredit`). La factura va siempre por el
`totalPrice`.

Para mostrar el medio en un listado, usar `paymentMethods` (p. ej. "Efectivo
+ QR + Gift card"), no `payment_type` (que solo dice `mixed`). `mixed` lo
pone el backend: **ningún body lo acepta** (`400`).

## 2. El paso de pago

### 2.1 Crear la venta sin forma de pago

```
POST /orders/in-store
{ "items": "<jwt>", "billing": {...}, "branchTransferId?": 15 }
→ Order { id, status: "pending", payment_type: null, paymentMethods: [],
          cashPaid: "0.00", cardPaid: "0.00", qrPaid: "0.00", totalPrice, advanceApplied, expiresAt, ... }
```

`payment_type` pasó a ser **opcional**. Sin él, la venta nace sin forma de
pago. Con él (`cash` | `card` | `qr`), todo se cobra con ese medio, como
antes: el POS viejo sigue funcionando igual.

**La gift card ya no va en la creación.** Mandar `giftCard` en este body da
`400` (campo no permitido). Va en el paso de pago.

### 2.2 Elegir la forma de pago

```
PUT /orders/:id/payment                                     (M, C — venta de su sucursal)
{
  "payments": [
    { "method": "cash", "amount": 100 },
    { "method": "qr",   "amount": 150 }
  ],
  "giftCard?": { "code": "GC-7K3P-9QXM", "amount?": 50 }
}
```

- `method`: `cash` | `card` (datáfono) | `qr`. Una parte por medio, cada una
  mayor a 0, como máximo un QR. La tarjeta online no entra acá.
- Las partes tienen que sumar **exactamente lo que queda por cobrar**:
  `totalPrice − advanceApplied − giftCard aplicada` (en una réplica,
  `− editCredit`). Si la gift card o el anticipo pagan todo:
  `"payments": []`.
- **Se puede repetir** mientras la venta siga `pending` y sin vencer: cada
  `PUT` reemplaza el reparto entero (también la gift card: sin `giftCard`, la
  venta queda sin gift card).
- La venta pasa a la **caja abierta de quien registra el pago** (sin caja →
  `409`).

Respuesta:

```jsonc
{
  "id": 812,
  "totalPrice": "300.00",
  "advanceApplied": "0.00",
  "giftCardApplied": "50.00",
  "giftCardBonus": "0.00",       // de giftCardApplied, lo que es bono de la gift card (18 §10.1)
  "cashPaid": "100.00", "cardPaid": "0.00", "qrPaid": "150.00",
  "payment_type": "mixed",
  "paymentMethods": ["cash", "qr", "giftCard"],
  "dailyCashId": 41,
  "expiresAt": "...",
  "nextStep": "qr",              // "confirm" | "qr"
  "voidedQrIds": []              // QR anulados en el banco por este cambio
}
```

`nextStep` dice qué hacer después:
- **`confirm`**: todo se cobra en el momento (efectivo, datáfono, gift card).
  El cajero cobra y llama `POST /orders/confirm/:id` (§3).
- **`qr`**: hay una parte por QR. El cajero cobra **primero** las otras partes
  (efectivo/datáfono), después genera el QR (§4) y la venta se confirma sola
  cuando el banco avisa el pago.

Errores:

| Respuesta | Cuándo |
|---|---|
| `400 Faltan Bs X: las partes del pago tienen que sumar Bs Y` / `400 Sobran Bs X: …` | la suma no da |
| `400 El medio "card_online" no se puede usar en el cobro de una venta en tienda` | medio no combinable |
| `400 El medio "cash" está repetido: va una sola parte por medio` | |
| `400 El monto en "cash" tiene que ser mayor a 0` | |
| `404 La venta #N no existe en esta sucursal, no está pendiente o ya venció` | |
| `409 No tienes una caja abierta: ábrela para registrar el pago de la venta` | |
| `409 El QR X de la venta #N ya se pagó: se confirma con ese pago` | se cambió la parte QR pero el cliente ya había pagado el QR anterior |
| `409 No se pudo anular el QR … en el banco` / `409 El banco no anuló el QR …` | BNB caído o no lo anuló: no se cambió nada, reintentar |
| `409 La venta #N tiene un QR generado por otro monto …` | se generó un QR mientras se cambiaba la forma de pago: reintentar |
| errores de la gift card | ver [18](18-gift-cards.md) §4 |

**Cambiar la forma de pago con un QR ya generado.** Si la parte QR **cambia
de monto**, el backend anula en el banco los QR generados antes de aplicar el
cambio (`voidedQrIds` en la respuesta): hay que generar uno nuevo. Si el
monto QR **no cambia**, el QR mostrado sigue sirviendo. Si el cliente ya pagó
el QR viejo → `409`: no tocar nada, ese pago confirma la venta.

**Si la venta vence** (`expiresAt`) sin confirmarse, pasa a `expired` y no
entra en ninguna caja: lo que el cajero haya cobrado en efectivo/datáfono se
le devuelve al cliente. Avisar con la cuenta regresiva de `expiresAt`.

## 3. Confirmar (`POST /orders/confirm/:id`)

Igual que antes para lo que se cobra en el momento, con tres `409` nuevos
(antes eran `404`):

| Respuesta | Qué hacer |
|---|---|
| `409 La venta #N todavía no tiene forma de pago: elígela antes de confirmar (PUT /orders/N/payment)` | ir al paso de pago |
| `409 La venta #N tiene una parte por QR: se confirma sola cuando se paga el QR` | generar el QR y esperar |
| `409 La venta #N se cobra con tarjeta online: se confirma sola …` | — |
| `409 La edición de la venta #N ya no está en curso (se canceló o venció): no se puede confirmar` | se cobraba la diferencia de una edición que ya se deshizo |

En el cobro de la diferencia de una edición, estos mensajes (y los del paso de
pago, §2.2) dicen **"La edición de la venta #N"**, con `N` = el número de la
venta original (§6.8).

Confirmar pasa la venta a la caja de quien confirma, como antes.

## 4. QR de una venta

```
POST /payments/generate-qr  { "orderId": 812, "gloss?": "..." }
GET  /payments/verify/:id
```

- El QR va **solo por la parte QR** (`qrPaid`), no por el total.
- `404 Order N not found, not pending or without a QR part`: la venta no
  tiene parte QR (o no está pendiente). Ya no se mira `payment_type`: una
  venta `mixed` con parte QR genera QR.
- `409 La forma de pago de la venta #N cambió mientras se generaba el QR:
  genera otro`: el QR generado se anuló, pedir otro.
- `verify` igual que antes (`true`/`false`; `404` si no tiene parte QR).

Cuando se paga el QR, la venta entera pasa a `sent` (las otras partes ya las
cobró el cajero).

## 5. Pantalla de cobro sugerida

1. Crear la venta sin `payment_type` (§2.1).
2. Pantalla "Cobrar": total, anticipo y "Por cobrar". Campos para efectivo,
   datáfono y QR, y "Usar gift card" (código → `POST /gift-cards/lookup` para
   mostrar `available`).
3. "Restante" en vivo = por cobrar − gift card − partes. Habilitar "Cobrar"
   con restante 0 (el backend igual valida).
4. `PUT /orders/:id/payment`. Si el cajero cambia algo, se vuelve a mandar.
5. Según `nextStep`: `confirm` → cobrar y `POST /orders/confirm/:id`;
   `qr` → cobrar el efectivo/datáfono, `POST /payments/generate-qr`, mostrar
   el QR y pollear `GET /payments/verify/:id`.

## 6. Editar una venta (modelo nuevo)

Editar sigue siendo **corregir**, no volver a vender: la venta original no se
modifica, se crea una **réplica** (otra orden, `inherited_id` = la raíz) con
los items nuevos. Lo que cambia:

- **Nunca vale menos que la venta que se edita** (`400`). Lo ya cobrado no se
  devuelve.
- **Se cobra solo la diferencia** (`editCredit` = lo ya pagado). Sin
  diferencia, la edición queda hecha en el acto; con diferencia, la réplica
  queda `pending` y se cobra con el paso de pago (§2), con cualquier medio o
  gift card.
- **`cancel-for-edit` ya no hace falta**: el `PATCH` acepta la venta tal como
  está (`sent` / `paid`).
- **Se puede deshacer** una edición sin cobrar (§6.4), y si se abandona,
  vuelve sola (§6.5).
- Lo ya cobrado sigue conservando su precio, igual que antes ([05](05-orders-lifecycle-and-pos.md) §7).
- **Hay un plazo para editar o cancelar** (§6.0): por defecto 10 días desde
  la venta.

### 6.0 Plazo para editar o cancelar (`saleEditDays`)

Una venta cobrada (`sent`/`paid`) se puede **empezar a editar o cancelar**
hasta **`saleEditDays` días después de su fecha** (por defecto **10**; el
mismo plazo para las dos cosas), hasta el fin de ese día en Bolivia. El
día de la venta es el día 0: vendida el martes 1/12 con 10 días, se edita o
cancela hasta el viernes 11/12 a las 23:59. `0` = solo el mismo día.

- Lo configura ADMIN/SUPERVISOR en `PATCH /settings` (`saleEditDays`, entero
  de 0 a 365) y se lee en `GET /settings`. **No se congela en la venta**: un
  cambio vale para todas, también las ya hechas.
- La fecha es la de la **venta** (`createdAt`; una versión editada conserva la
  de la venta original), no la de la última edición.
- `GET /orders` y `GET /orders/:id` traen **`editableUntil`** (ISO): el
  instante en que **deja** de poder editarse o cancelarse (exclusivo — el
  inicio del día siguiente al último). Mostrar "Editar" y "Cancelar venta"
  solo si `now < editableUntil` y la venta está `sent`/`paid`. Para mostrar el
  último día: `editableUntil − 1 ms` en hora de Bolivia.
- Pasado el plazo, `edit-reprice`, `PATCH /orders/:id` y `cancel-for-edit`
  responden **`409 El plazo para editar la venta #N venció el 11/12/2026 (10
  días desde la venta)`**, y `POST /orders/cancel/:id` **`409 El plazo para
  cancelar la venta #N venció el …`**.
- No cuenta para: una venta `pending` (sin cobrar: se cancela siempre), una
  edición ya en curso (`cancelled_for_edit`, con `pendingEdit`: se puede
  cobrar, deshacer o volver a guardar aunque el plazo venza en el medio).

### 6.1 Vista previa (`POST /orders/:id/edit-reprice`)

Ahora acepta la venta `sent`, `paid` o `cancelled_for_edit` (antes solo esta
última) y trae más datos:

```jsonc
POST /orders/:id/edit-reprice      { "items": "<jwt del carrito nuevo>" }
→ {
  "items": [ ... ], "total": "320.00", "advanceApplied": "0.00", "errorsStock": [],
  "keptPrices": [ ... ],            // igual que antes
  "shipmentPrice": "0.00",          // web: el envío que ya pagó el cliente
  "orderTotal": "320.00",           // total de la venta corregida (con ese envío)
  "editCredit": "300.00",           // lo ya pagado
  "minimumTotal": "300.00",         // no puede quedar por debajo
  "belowMinimum": false,            // true = el PATCH daría 400: avisar y no dejar guardar
  "amountDue": "20.00",             // la diferencia a cobrar (0 si no hay)
  "differenceBlocked": false        // web con diferencia: el PATCH daría 409
}
```

`belowMinimum` **no es un error** acá (para poder mostrarlo mientras se arma
el carrito): solo el `PATCH` lo rechaza. Mostrar "La venta corregida no
puede valer menos de Bs `minimumTotal`" y deshabilitar "Guardar".

### 6.2 Guardar (`PATCH /orders/:id`)

```
PATCH /orders/:id                  (M, C — venta de su sucursal, sent / paid / cancelled_for_edit)
{ "items": "<mismo jwt>" }
→ { ...la réplica, "amountDue": "20.00", "nextStep": "payment" | "done" }
```

- **`nextStep: "done"`** (sin diferencia): la réplica ya está confirmada
  (`sent` en tienda; en la web, el mismo estado que tenía la venta) y la
  original pasó a `completed_edition`. Listo.
- **`nextStep: "payment"`** (con diferencia): la réplica queda `pending`,
  sin forma de pago, con `expiresAt`. La original queda `cancelled_for_edit`
  mientras tanto. Cobrar **sobre la réplica** (su `id`, no el de la
  original): `PUT /orders/<réplica>/payment` por `amountDue` → confirmar o QR
  (§2–§4). Al confirmarse, la edición termina: la original pasa a
  `completed_edition`.

Errores:

| Respuesta | Cuándo |
|---|---|
| `400 La venta editada (Bs X) no puede valer menos que la venta #N (Bs Y)` | total menor al original |
| `409 El plazo para editar la venta #N venció el DD/MM/AAAA (X días desde la venta)` | pasó `saleEditDays` (§6.0); también en `edit-reprice` y `cancel-for-edit` |
| `409 La venta #N ya tiene una edición sin cobrar: cóbrala o cancélala` | ya hay una réplica `pending` viva: una edición a la vez (está en `pendingEdit` del listado) |
| `409 La venta web #N editada queda Bs X más cara: cobrar la diferencia de una venta web todavía no se puede` | §6.6 |
| `404 Order N not found or not paid / sent / cancelled for edit` | |
| `400 Order N cannot be edited: … (e.g. FedEx shipping orders)` | igual que antes |
| `400 Insufficient stock …` | solo las unidades **nuevas** necesitan stock (las que ya tenía la venta no se vuelven a pedir) |

### 6.3 La caja en una edición

Cada versión guarda **su propia plata en su propia caja**:
- la original, lo que se cobró al venderla (en la caja de entonces);
- la réplica, **solo la diferencia**, en la caja de quien la cobra.

Una edición sin diferencia no pide caja y no mueve plata. Ya no vale lo que
decía [05](05-orders-lifecycle-and-pos.md) §7 de que "la venta corregida no
pide cobrar la diferencia".

Eso es lo que guarda la base y lo que suman la caja y el Excel. Al
**mostrar** la venta, el listado y el detalle juntan la plata de todas las
versiones (§6.8).

### 6.4 Deshacer una edición sin cobrar

```
POST /orders/:id/cancel-edit       (M, C)    :id = la venta original o su réplica
→ la venta original, de vuelta en su estado (sent en tienda; en la web sent o paid)
```

- Cancela la réplica `pending` (anula sus QR en el banco y libera su gift
  card) y la original vuelve como estaba: su stock y su plata nunca se
  tocaron.
- `POST /orders/cancel/:id` **sobre la réplica pendiente** hace lo mismo
  (cancela la edición, no deja la original trabada).
- Idempotente: si ya se deshizo, devuelve la venta igual.
- `409 El QR … ya se pagó: la venta se confirma con ese pago`: no se puede
  deshacer, el pago de la diferencia ya entró.
- `409 La venta #N quedó trabada en una edición del sistema anterior (su
  stock ya se liberó): termínala editándola`: ventas que quedaron en
  `cancelled_for_edit` con el modelo viejo. Esas solo se resuelven guardando
  una edición.
- `409 La venta #N no tiene una edición sin cobrar`: la venta no está en
  edición.

Pantalla sugerida: en modo edición (y en la pantalla de cobro de la
diferencia), un botón "Cancelar edición".

### 6.5 Edición abandonada: vuelve sola

Si la réplica **vence** sin cobrarse, se cancela, o una venta queda en
`cancelled_for_edit` sin réplica por más de `RESERVATION_EXPIRE_MINUTES`
(p. ej. alguien llamó al `cancel-for-edit` viejo y no siguió), **la venta
original vuelve sola** a su estado. Es perezoso: pasa en la próxima lectura
de `GET /orders`, `GET /orders/:id` o el export. No hay que hacer nada; si una
venta aparece de nuevo como `sent`, es por esto.

### 6.6 Ventas web

Una edición web **sin diferencia** (p. ej. cambiar talla) funciona igual que
en tienda (`nextStep: "done"`; la réplica conserva el estado `paid`/`sent` y
el envío pagado). **Con diferencia** → `409` hasta una segunda etapa: usar
`differenceBlocked` de la vista previa para avisar antes.

### 6.7 Flujo de la pantalla de edición

1. "Editar" (solo con `now < editableUntil`, §6.0) en una venta `sent`/`paid` → precargar el carrito con sus items
   (`GET /orders/:id`) y armarlo con `POST /cart`. **No** llamar
   `cancel-for-edit`.
2. Después de cada cambio → `POST /orders/:id/edit-reprice`. Mostrar líneas,
   `orderTotal`, `amountDue` ("A cobrar: Bs 20"), `belowMinimum`,
   `differenceBlocked`.
3. "Guardar" → `PATCH /orders/:id` con el mismo token.
   - `done` → listo, mostrar la venta corregida.
   - `payment` → abrir la pantalla de cobro (§5) **con el `id` de la réplica**
     y "Por cobrar" = `amountDue`. Botón "Cancelar edición" (§6.4).
4. Al confirmarse el cobro, la edición termina sola.
5. Si el cajero sale de la pantalla de cobro sin terminar, la venta queda en
   el listado con `pendingEdit` (§6.8): "Cobrar edición" retoma el cobro con
   `pendingEdit.id`, y "Cancelar edición" la deshace.

### 6.8 Cómo se ve una venta editada

En la base, una venta editada es una **cadena de órdenes**: la original y una
réplica por cada edición. El backend la muestra como **una sola venta**:

| Qué | Cómo |
|---|---|
| **Número** | La réplica trae `inherited_id` = el número de la venta **original**, también si se editó varias veces (todas las réplicas apuntan a la primera). Mostrar `inherited_id ?? id` |
| **Listado** (`GET /orders`) | Una fila por venta: la versión vigente. Las versiones reemplazadas (`completed_edition`) no salen (igual que antes), y **la réplica sin cobrar tampoco**: mientras la diferencia no se cobra, la venta aparece una sola vez, como estaba (`cancelled_for_edit`), con `pendingEdit`. Una edición **abandonada** (réplica vencida) no sale nunca, tampoco con `?status=expired` (ahí solo salen ventas vencidas de verdad). Buscar por número (`?orderId=`) también da una sola fila |
| **Plata** | En el listado y el detalle, `cashPaid` / `cardPaid` / `qrPaid` / `giftCardApplied` de la versión vigente son los de **toda la venta**: lo cobrado al venderla + lo cobrado en cada edición. `totalPrice` y `paymentMethods` ya eran de toda la venta. `advanceApplied` no cambia (la réplica ya lleva el anticipo entero) |
| **Edición sin cobrar** | `pendingEdit: { id, totalPrice, amountDue, expiresAt }` en la versión que se está corrigiendo: `id` = la réplica (para `PUT /orders/:id/payment`, `POST /orders/:id/cancel-edit` o el QR), `totalPrice` = el total corregido, `amountDue` = la diferencia, `expiresAt` = hasta cuándo se puede cobrar (después la edición vuelve sola, §6.5). `null` si no hay |
| **Detalle** | `GET /orders/:id` con el `id` de la versión vigente (el que viene en el listado). Con el número original de una venta ya editada devuelve la versión vieja (`completed_edition`), no la actual |
| **Cliente web** (`orders[]` de `GET /web-page/customers/me`, y `GET /web-page/customers/order/:id`) | En la lista, solo la versión vigente de cada venta; en la lista y el detalle, la plata de toda la venta ([08](08-customer-account.md)) |
| **Factura** | Editar **no toca la factura**: la venta muestra la de antes de la edición con **`facturaDesactualizada: true`** (cualquier edición). Solo si el cliente pide la factura nueva: anular la vieja y facturar la versión vigente ([07](07-branches-daily-cash-billing.md) "Factura de una venta editada") |
| **Cancelar la venta durante una edición** | `POST /orders/cancel/:id` sobre la venta `cancelled_for_edit` (la fila con `pendingEdit`) → `409 La venta #N tiene una edición en curso: cóbrala o cancela la edición (POST /orders/N/cancel-edit) antes de cancelar la venta`. Primero `cancel-edit`, después cancelar |
| **Plazo** | Editar o cancelar una venta cobrada, solo hasta `editableUntil` (`saleEditDays`, §6.0); cobrar o deshacer una edición ya empezada, siempre |
| **Cancelar una venta facturada** | `POST /orders/cancel/:id` → `409 La venta #N tiene la factura N° X (…): anúlala primero…` mientras **alguna versión** tenga una factura viva (no `ANULADA`/`RECHAZADA`). Primero anular la factura, después cancelar; con una `REVERTIDA` no se puede cancelar. **Editar no lo pide** (editar nunca toca la factura) |
| **Mensajes de error** | Nombran la venta por su número: "La venta #100 …", y la réplica sin cobrar como **"La edición de la venta #100 …"** (cobrar, confirmar, QR, cancelar la edición). El cierre de caja la lista como `#100 (edición)`. Mostrarlos tal cual |
| **Otros lugares con una orden** | Kardex: `saleId` ([06](06-inventory-and-warehouse.md)). Consumos de una gift card: `order.saleId`, `order.saleStatus` y `counted` ([18](18-gift-cards.md) §3). Venta de retiro de un pedido: `pickupOrder.inherited_id` ([13](13-prepaid-branch-requests.md)) |

Ejemplo: venta #100 de Bs 300 en efectivo; el martes se edita a Bs 350 y la
diferencia se cobra por QR (réplica #120).

```jsonc
// GET /orders → una fila
{
  "id": 120, "inherited_id": 100, "edited": true, "status": "sent",
  "totalPrice": "350.00",
  "cashPaid": "300.00", "cardPaid": "0.00", "qrPaid": "50.00", "giftCardApplied": "0.00",
  "giftCardBonus": "0.00",       // sumado en toda la venta, como giftCardApplied
  "paymentMethods": ["cash", "qr"], "payment_type": "mixed",
  "editCredit": "300.00", "pendingEdit": null
}
```

Antes de cobrar los Bs 50, la misma fila era la original:

```jsonc
{
  "id": 100, "inherited_id": null, "status": "cancelled_for_edit",
  "totalPrice": "300.00", "cashPaid": "300.00", "qrPaid": "0.00",
  "pendingEdit": { "id": 120, "totalPrice": "350.00", "amountDue": "50.00", "expiresAt": "..." }
}
```

Las respuestas de las **acciones** (crear, `PUT …/payment`, confirmar,
`PATCH`) siguen trayendo la plata **de esa orden**: en el cobro de la
diferencia usar `amountDue`, no esos campos. La caja, el Excel y la factura no
cambian (cada versión cuenta su plata en su caja, §6.3).

## 7. Listados, export y factura

- **`GET /orders?paymentType=`**: `cash`/`card`/`qr`/`card_online` = toda
  venta que **usó** ese medio, sola o combinada; `mixed` = las que combinaron
  más de un medio de dinero. (Antes filtraba por el único `payment_type`: una
  venta pagada entera con gift card o anticipo ya no sale en `cash`.)
- **Excel de ventas** (`GET /orders/export/exel`):
  - No lista ventas `pending` (sin cobrar no es venta; así una edición sin
    cobrar no aparece como otra venta).
  - "Tipo Pago" muestra los medios unidos (`cash + qr + giftCard`).
  - Cada venta trae, desde la columna I, **Efectivo / Tarjeta / QR / Gift
    card / Anticipo**: lo cobrado con cada medio en toda la venta (una
    editada, sumando sus versiones), sin el envío; suman el "Total" de la
    venta. Tarjeta = datáfono (venta `in_store`) o tarjeta web (`online`).
  - Los totales son **lo cobrado en el período, en el día en que entró**
    (cuadran con las cajas): "TOTAL EFECTIVO", "TOTAL QR", "TOTAL TARJETA
    (POS)", "TOTAL TARJETA ONLINE", más filas nuevas **"TOTAL GIFT CARD"** y
    **"TOTAL ANTICIPOS DE PEDIDOS"**, que con los medios suman "TOTAL DE
    VENTAS". Una edición cuenta solo la diferencia que cobró.
  - **"INCLUYE: COBRADO POR EDICIONES DE VENTAS DE OTROS DÍAS"**: plata de
    diferencias cobradas en el período por ediciones de ventas de otro día
    (está en los totales pero su venta no está en el listado).
- **Caja** (`GET /dailyCash/current`, cierre): cada medio suma lo cobrado con
  él (`cashPaid`/`cardPaid`/`qrPaid`), así que una venta mixta reparte su
  plata. Ver [07](07-branches-daily-cash-billing.md).
- **Factura de una venta**: el método de pago SIAT es el de la combinación
  usada (p. ej. 13 = efectivo + QR, 35 = efectivo + gift card, 115 =
  efectivo + QR + gift card), contando también el medio real del anticipo
  del pedido. Editar no toca la factura (`facturaDesactualizada`, §6.8); si
  se vuelve a facturar, la nueva cubre **la venta entera** (todas sus
  versiones). Nada que mandar desde el front.
