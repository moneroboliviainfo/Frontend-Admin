# Ciclo de vida de la orden

## Estados (`OrderStatus`)

```
PENDING   → recién creada, esperando pago. Reserva stock, no lo descuenta.
SENT      → in-store: pago confirmado y entregado en el momento.
PAID      → online: pago confirmado, falta despachar.
PAID → SENT   (solo online, vía "cambiar estado" = marcar despachada)
PENDING/PAID/SENT → CANCELLED
PAID/SENT → CANCELLED_FOR_EDIT → (se crea una orden nueva) → la vieja pasa a COMPLETED_EDITION
PENDING vencida (sin pagar a tiempo) → EXPIRED   (perezoso, se detecta en la
                                                    próxima lectura, no hay cronjob)
EXPIRED → PAID   (solo si llega un pago con tarjeta aprobado después de vencer)
```

Puntos clave:
- **El stock se descuenta recién al confirmar el pago** (PENDING→SENT o
  PAID), nunca al crear la orden. Al crear solo se **reserva** (con
  expiración).
- **Cancelar** restaura el stock (revierte la reserva/descuento), no importa
  en qué estado estuviera (salvo `CANCELLED_FOR_EDIT`→`COMPLETED_EDITION`,
  que no es cancelación).
- **"Editar" una orden pagada nunca la modifica**: se crea una **orden
  nueva** (réplica) enlazada por `inherited_id`; la vieja queda
  `CANCELLED_FOR_EDIT` mientras dura la edición y `COMPLETED_EDITION` al
  terminar. Desde el modelo nuevo (ver
  [19](19-payment-step-and-sale-edits.md) §6) la réplica cobra la diferencia
  y una edición sin cobrar se puede deshacer. Si el frontend muestra
  historial, mostrá la cadena completa, no solo el id que el usuario tiene a
  mano.

## `OrderType`: `in_store` | `online`

Determina qué descuentos aplican (los de la tienda física o los de la web
**de la sucursal de la venta**, ver [09](09-admin-catalog-crud.md)
§Descuentos), el `payment_type` permitido, y varía el flujo de confirmación.

## `PaymentType`: `qr` | `cash` | `card` | `card_online` | `mixed` | `null`

- `cash` y `card` (tienda física, datáfono) se tratan igual: confirmación
  **manual** por el cajero/manager, nunca automática.
- `qr` (BNB) y `card_online` (Cybersource) se confirman por **webhook**, el
  frontend no llama nada para "cerrar" el pago.
- **`mixed`**: venta en tienda cobrada con varios medios (efectivo +
  datáfono + QR). Lo pone el backend; ningún body lo acepta.
- **`null`**: venta en tienda que todavía no eligió la forma de pago.
- Para mostrar con qué se pagó, usar `paymentMethods`
  (`["cash","qr","giftCard"]`). Detalle en
  [19-payment-step-and-sale-edits.md](19-payment-step-and-sale-edits.md) §1.

## Flujo POS completo

### 1. Login y apertura de caja
```
POST /auth/login                 → token de MANAGER o CASHIER
POST /dailyCash/open
{ "openingAmount": "200.00" }
```
**Cada cajero/encargado abre la suya** (una por usuario; varias por
sucursal). Al entrar al POS:
1. `GET /dailyCash/pending-count` — si devuelve una caja, su dueño tiene que
   registrar el conteo (`POST /dailyCash/:id/count`) antes de seguir: se cerró
   sola a la medianoche.
2. `GET /dailyCash/current` — si tiene una abierta, seguir; si da 404, pedir
   el monto de apertura y `POST /dailyCash/open`.

**Sin caja abierta no se puede vender ni confirmar**:
`409 No tienes una caja abierta: ábrela para vender`. Detalle en
[07-branches-daily-cash-billing.md](07-branches-daily-cash-billing.md).

### 2. Armar la venta
```
GET /billing/:ci                        (opcional: autocompletar datos del cliente)
POST /cart?type=in_store
POST /orders/reprice   { "items": "<jwt>", "type": "in_store", "branchId?": <la del cajero>, "branchTransferId?": <pedido> }
```

**Si la prenda no está en esta tienda** pero sí en otra: el cajero la
**pide** (`GET /variants/branch-stock/:variantId` → `POST /branch-transfers/requests`).
Dos opciones:
- **Sin cobro**: cuando la prenda llega, el cliente vuelve y se le hace una
  venta normal. Ver
  [11-central-warehouse-and-branch-transfers.md](11-central-warehouse-and-branch-transfers.md) §5.
- **Cobrando al pedir** (anticipo en efectivo, tarjeta o QR; no se factura):
  cotizar, cobrar y crear con nombre, teléfono y CI. Al retirar se cobra solo
  la diferencia. Ver [13-prepaid-branch-requests.md](13-prepaid-branch-requests.md).

**Si el carrito tiene una prenda de un pedido que espera a su cliente**
(`GET /branch-transfers?awaitingPickup=true&variantIds=...`), preguntá
"¿es el pedido #N de <cliente>?" y, si sí, mandá `branchTransferId` en el
reprice y en la creación. Sin eso, la unidad reservada no cuenta como
disponible y la venta falla por stock. Si el pedido se cobró al pedir, el
reprice devuelve `advanceApplied` y `amountDue`: **cobrá `amountDue`**, no
`total` ([13](13-prepaid-branch-requests.md) §6).

### 3. Crear la orden
```
POST /orders/in-store
{ "items": "<token>", "payment_type?": "cash", "billing": {...}, "branchTransferId?": <pedido> }
→ Order { id, status: "pending", totalPrice, payment_type, paymentMethods, ... }
```
`payment_type` es **opcional**: sin él, la venta nace sin forma de pago
(`payment_type: null`) y se elige en el paso siguiente. Con él, todo con ese
medio, como antes.

### 3b. Elegir la forma de pago (pagos mixtos, gift card)
```
PUT /orders/:id/payment
{ "payments": [ { "method": "cash", "amount": 100 }, { "method": "qr", "amount": 150 } ],
  "giftCard?": { "code": "GC-…", "amount?": 50 } }
→ { ..., "nextStep": "confirm" | "qr" }
```
Repetible mientras la venta siga `pending`. La gift card **solo** se aplica
acá. Body, errores y pantalla sugerida en
[19-payment-step-and-sale-edits.md](19-payment-step-and-sale-edits.md) §2–§5.

### 4. Confirmar el pago

**Todo en el momento** (efectivo, datáfono, gift card; `nextStep: "confirm"`)
— el cajero cobra y confirma a mano:
```
POST /orders/confirm/:id
→ Order { status: "sent" }   (stock recién se descuenta acá)
```
Solo funciona si la orden está `PENDING` y es `IN_STORE`. Si la orden es de
otra sucursal, `404`. Sin forma de pago elegida, con una parte por QR o con
tarjeta online → `409` (ver [19](19-payment-step-and-sale-edits.md) §3).

**Con parte QR** (`nextStep: "qr"`): el cajero cobra primero lo demás y
después:
```
POST /payments/generate-qr { "orderId": 1 }      → QR solo por la parte QR (qrPaid)
→ mostrar QR al cliente, pollear /payments/verify/:id
```
La confirmación la hace el webhook de BNB solo — no hay paso manual.

### 5. Facturar (opcional, manual)
```
POST /orders/:orderId/facturar
{ branchId se resuelve solo — no lo mandes ...tipoFacturaDocumento, codigoDocumentoSector, codigoMoneda, tipoCambio, etc. }
```
Confirmar el shape exacto en Swagger (`FacturarOrderDto`) — trae bastantes
campos de catálogo SIAT (tipo de documento, moneda, tipo de cambio). Si la
orden ya tiene factura, o no es de la sucursal del usuario, falla — **salvo
que la factura actual esté ANULADA o RECHAZADA**: ahí el mismo endpoint
**refactura**, con los datos del cliente corregidos en el body si hace falta
(ver [07-branches-daily-cash-billing.md](07-branches-daily-cash-billing.md)).
**La factura PDF no vuelve en esta respuesta** — al cliente se le manda por
email si se indicó uno. No hay endpoint para reimprimir desde el POS
(decisión deliberada: si tu flujo necesita reimpresión física, avisá antes
de asumir que existe).

### 6. Cancelar una venta (si hace falta)
```
POST /orders/cancel/:id      → CANCELLED, restaura stock y reserva (una venta cobrada, solo dentro de saleEditDays: ver 19 §6.0)
```
Una venta cobrada **con factura viva** (en cualquiera de sus versiones) no se
cancela: `409 La venta #N tiene la factura N° X (VALIDADA): anúlala primero
(POST /facturacion/facturacion/anulacion) y después cancela la venta`. Con
la factura `PENDIENTE`/`ENVIADA`/`OBSERVADA` (contingencia): esperar a que
SIAT la valide. Con una `REVERTIDA`: la venta ya no se puede cancelar (el SIN
no deja volver a anularla). Flujo en el front: "Anular factura" → "Cancelar
venta". Una venta sin cobrar (`pending`) se cancela siempre.
Cualquier estado (`PENDING`, `PAID`, `SENT`) menos ya cancelada/completada.
Guarda quién y cuándo (`cancelledBy`, `cancelledAt`). Si la orden es la
**réplica pendiente de una edición**, cancelarla **deshace la edición**: la
venta original vuelve (ver [19](19-payment-step-and-sale-edits.md) §6.4). Si
la venta se pagó en parte con gift card, el saldo vuelve a la gift card solo. Si la venta retiraba
un pedido entre sucursales, ese pedido vuelve a "esperando al cliente". Si
además el pedido se cobró al pedir, al cliente se le devuelve solo lo que
cobró esta venta (`totalPrice − advanceApplied`); el anticipo sigue en el
pedido. Para **corregir** una venta de retiro de un pedido cobrado usá
**editar** (paso 7), no cancelar: si el plazo ya venció, una venta nueva no
se puede enlazar y el cliente pierde el anticipo.

### 7. Editar una venta ya cerrada

> **Modelo nuevo.** El detalle completo (respuestas, errores, cobrar la
> diferencia, deshacer, vuelta automática) está en
> [19-payment-step-and-sale-edits.md](19-payment-step-and-sale-edits.md) §6.
> Acá, el resumen y la regla de precio.

```
POST /orders/:id/edit-reprice   { "items": "<jwt>" }      → vista previa (después de cada cambio)
PATCH /orders/:id               { "items": "<mismo jwt>" } → { ...réplica, amountDue, nextStep: "done" | "payment" }
POST /orders/:id/cancel-edit                               → deshacer una edición sin cobrar
```

- Se edita la venta tal como está (`sent` / `paid`): **ya no hace falta**
  `POST /orders/cancel-for-edit/:id` (sigue existiendo por compatibilidad).
- La venta corregida **no puede valer menos** que la original (`400`).
- **Sin diferencia** (`nextStep: "done"`): queda hecha en el acto; la
  original pasa a `completed_edition`.
- **Con diferencia** (`nextStep: "payment"`): la réplica (otro `id`) queda
  `pending` y se cobra `amountDue` con el paso de pago **sobre la réplica**
  (`PUT /orders/<réplica>/payment` → confirmar o QR). Al confirmarse termina
  la edición. Si no se cobra, se deshace con `cancel-edit` o vuelve sola al
  vencer.
- Una edición a la vez (`409` si ya hay una réplica sin cobrar).
- Ventas web: solo sin diferencia (con diferencia → `409`).
- Los pedidos online con envío FedEx **no se pueden editar**:
  `400 Order N cannot be edited: it cannot be recreated for its type (e.g. FedEx shipping orders)`.
  Ocultá "editar" para esos pedidos.

**Precio en la venta corregida (desde el 10/11/2026).** Editar es corregir
un error de registro, no volver a vender: lo que ya se cobró **conserva el
precio y el descuento de la venta original**, aunque hoy sean otros.
- Va **por producto**, no por variante: cambiar talla o color del mismo
  producto mantiene el precio cobrado.
- Hasta la cantidad que tenía ese producto en la venta original. Las
  unidades de más, o un producto que no estaba, van **al precio de hoy**,
  en una línea aparte (la venta corregida puede traer dos líneas de la misma
  variante con distinto precio: mostrarlas tal cual).
- Las prendas de un pedido cobrado siguen con su precio congelado, como
  antes.
- **Vista previa:** en modo edición, después de cada cambio del carrito,
  usar `POST /orders/:id/edit-reprice` **en vez de** `POST /orders/reprice`
  (que no conoce la venta y mostraría los precios de hoy). Acepta la venta
  `sent`, `paid` o `cancelled_for_edit` (M, C — solo su sucursal, si no
  `404`):

  ```
  POST /orders/:id/edit-reprice
  { "items": "<jwt del carrito nuevo>" }
  →
  {
    "items": [ { "variantId", "quantity", "unit_price", "discountValue", "totalPrice" } ],
    "total": "260.00",
    "advanceApplied": "0.00",          // pedido cobrado que la venta retiraba (si hay)
    "errorsStock": [],
    "keptPrices": [                    // lo cobrado en la venta original, una entrada por línea
      { "productId": 7, "productName": "Polera P", "unitPrice": 100,
        "discountValue": 20, "quantity": 2, "remaining": 0 }
    ],
    "shipmentPrice": "0.00",           // web: el envío ya pagado (se conserva)
    "orderTotal": "260.00",            // total de la venta corregida
    "editCredit": "160.00",            // lo ya pagado
    "minimumTotal": "160.00",          // no puede quedar por debajo
    "belowMinimum": false,             // true = el PATCH daría 400
    "amountDue": "100.00",             // diferencia a cobrar
    "differenceBlocked": false         // web con diferencia: el PATCH daría 409
  }
  ```

  Son exactamente los números que va a usar el `PATCH` con ese mismo
  carrito. `remaining` = unidades de ese producto que todavía entrarían al
  precio original: sirve para avisar "Polera P: precio original 80 (quedan
  N u.)". Para buscar y agregar prendas se sigue usando `GET /variants`, que
  muestra el precio de hoy (no sabe de la edición). Sin stock para las
  unidades **nuevas** → `400`, igual que `reprice`.

#### Flujo de la pantalla de edición

1. El cajero toca "Editar" en una venta `sent`/`paid`. Precargar el carrito
   con sus items (`GET /orders/:id`) y armarlo con
   `POST /cart?type=<type de la venta>` y `branchId` de la venta en el body.
   Para buscar prendas, `GET /variants`.
2. **Después de cada cambio del carrito** → `POST /orders/:id/edit-reprice`.
   Los precios, líneas, total y "A cobrar" (`amountDue`) salen **de esta
   respuesta**. Con `belowMinimum: true` deshabilitar "Guardar" ("no puede
   valer menos de Bs `minimumTotal`"); en la web, con
   `differenceBlocked: true`, avisar que no se puede cobrar la diferencia.
3. "Guardar" → `PATCH /orders/:id` con el **mismo** token. Con
   `nextStep: "done"`, listo. Con `"payment"`, abrir la pantalla de cobro con
   el **`id` de la réplica** y "Por cobrar" = `amountDue`, con un botón
   "Cancelar edición" (`POST /orders/:id/cancel-edit`).

Errores de `edit-reprice`:
- `404 Order N not found or not paid / sent / cancelled for edit`: la venta
  no está en esos estados o es de otra sucursal.
- `400 Insufficient stock for variants: [ids]`: no hay stock para las
  unidades nuevas; marcar esas variantes. Mismo error que daría el `PATCH`.
- `401 Invalid or expired token`: el token del carrito venció; volver a
  armarlo con `POST /cart`.

Cómo mostrar `keptPrices`:
- `unitPrice` es el **precio de lista** cobrado y `discountValue` el % que
  se le aplicó. Mostrar por ejemplo "Polera P — precio original Bs 100 −20%
  (quedan 2 u.)". No calcular el total en el front: los totales vienen
  ya redondeados en `items[].totalPrice`, `total` y `orderTotal`.
- Puede haber **varias entradas del mismo producto** (la venta original
  tenía varias líneas): sumar `remaining` por `productId` para el aviso.
- `remaining: 0` en todas = ya se usaron todas las unidades al precio
  original; lo que se agregue va al precio de hoy.
- En `items` puede venir **la misma variante en dos líneas** con distinto
  precio (parte al precio original, parte al de hoy). Mostrarlas así, sin
  juntarlas.

Ejemplo: la venta original tenía 2 Polera P (talla 36) a Bs 100 −20% = 160.
Hoy la Polera P vale 100 sin descuento.

| Carrito nuevo | `items` de `edit-reprice` | `orderTotal` | `amountDue` | ¿Se puede guardar? |
|---|---|---|---|---|
| 2 P talla 38 | 2 × 100 −20% = 160 | 160 | 0 | sí, `done` |
| 1 P talla 36 | 1 × 100 −20% = 80 | 80 | 0 | **no**: `belowMinimum` (80 < 160) |
| 3 P talla 38 | 2 × 100 −20% = 160 y 1 × 100 = 100 | 260 | 100 | sí, `payment` (cobrar 100) |
| 2 P + 1 Q (otro producto) | P a 160 y Q al precio de hoy | 160 + Q | Q | sí, `payment` |

**La caja**: cada versión guarda su propia plata en su caja. La original, lo
que se cobró al venderla; la réplica, **solo la diferencia**, en la caja de
quien la cobra. Una edición sin diferencia no pide caja ni mueve plata.

### Despachar un pedido online (PAID → SENT)
```
PUT /orders/change-status/:id
{ "trackingCode?": "..." }
```
Marca como despachado un pedido online `PAID` de tu sucursal. Nacional: sin
body. FedEx: el `trackingCode` ya se generó solo al crear la orden, así que
tampoco hace falta mandarlo; si se manda, reemplaza al existente (corrección
manual). Guarda quién y cuándo (`sentBy`, `sentAt`). Hasta el 30/09/2026 este
endpoint fallaba siempre con `500`; ya funciona.

**FedEx con la guía cancelada** (`fedexShipmentCancelled: true` en una orden `paid`):
pasa si un pago con tarjeta llegó tarde, FedEx ya había cancelado el envío y no se
pudo crear otro. El `trackingCode` guardado no sirve. Sin un código distinto, este
endpoint responde `400 The FedEx shipment of this order was cancelled: a new tracking
code is required`. En la pantalla de despacho, mostrá una alerta ("Guía cancelada:
generar otra en FedEx") y pedí el código nuevo antes de despachar. Al guardarlo,
`fedexShipmentCancelled` vuelve a `false`.

**Qué buscar y dónde**: una venta web sale primero del depósito de la sucursal y
lo que falte, del piso. En `GET /orders` y `GET /orders/:id`, cada línea trae
`fromWarehouse` y `fromSalesFloor` ya resueltos. En la pantalla de despacho, por
línea: "Sacar `fromWarehouse` del depósito y `fromSalesFloor` del piso". Es lo
mismo que en un pedido entre tiendas; el cliente no recibe estos campos.

**`missingQuantity`** (casi siempre `0`): un pago con tarjeta que llegó con la orden
vencida se confirma aunque ya no haya stock. Esas unidades van dentro de
`fromSalesFloor` y dejan el piso en negativo, pero no están. Mostrá una alerta por
línea: "Faltan `missingQuantity`: conseguir con un pedido a otra tienda o a la
central". El piso vuelve a cuadrar cuando entra esa prenda; el campo no cambia
después, queda como registro. Si la prenda no existe en ningún lado, la devolución
y la anulación de la factura se hacen a mano.

#### Aviso de ventas en línea por despachar
```
GET /orders/pending-count?branchId=     (A, S, M, C)
→ {
    "toShip": 4,                  // ventas online PAID (pagadas, sin enviar)
    "toShipFedex": 1,             // de esas, cuántas van por FedEx
    "fedexNeedsNewTracking": 0,   // FedEx con la guía cancelada: no se despachan sin código nuevo
    "oldestPaidAt": "2026-11-17T15:20:00.000Z",  // null si toShip = 0
    "orderIds": [812, 815, 820, 821]             // la de pago más antiguo primero
  }
```
Mismo patrón que `GET /branch-transfers/pending-count`: consultarlo cada ~30 s
(no hay websockets) y mostrar el badge con `toShip`.

- **Sucursal**: MANAGER/CASHIER cuentan siempre la suya (`branchId` se
  ignora). ADMIN/SUPERVISOR: la de `?branchId`, o **todas** si no se manda
  (a diferencia de `GET /orders`, que exige sucursal).
- **`orderIds`**: para redirigir. Con una sola, ir directo a su detalle
  (`GET /orders/:id`); con varias, al listado `GET /orders?type=online&status=paid`
  (o a la primera, que es la que más espera). El ADMIN sin `branchId` recibe ids
  de varias sucursales: `GET /orders/:id` le funciona igual, pero para el listado
  necesita elegir sucursal.
- **`fedexNeedsNewTracking` > 0**: alerta aparte ("Guía FedEx cancelada"), ver
  arriba.
- **`oldestPaidAt`**: para "hay una venta esperando desde hace X".

### 8. Cerrar caja
```
GET /dailyCash/current                 → summary: totales en vivo por medio de pago
                                         + expenses: gastos y retiros de la caja
POST /dailyCash/:id/expenses           (opcional: gastos/retiros que falten)
POST /dailyCash/:id/close
{ "closingAmount": "1090.00", "closingNote?": "..." }   // solo el efectivo contado
```
Pantalla de cierre: mostrar del `summary` de `GET /dailyCash/current` el
total en **efectivo**, **tarjeta** y **QR**, los **gastos** y **retiros**
(`expenses`, `withdrawals`) y el **efectivo esperado en el cajón**
(`expectedCash`, ya descontados los gastos y retiros); dejar agregar los
gastos/retiros que falten antes de contar. El cajero cuenta solo el efectivo
y lo manda como `closingAmount`. La respuesta del cierre trae lo mismo
guardado (`cashAmount`, `cardAmount`, `qrAmount`, `expensesAmount`,
`withdrawalsAmount`, `expectedCashAmount`); sobrante/faltante =
`closingAmount − expectedCashAmount`.

**Gastos y retiros durante el turno**: cuando el cajero paga algo con la
plata del cajón (taxi, limpieza…) o la saca (depósito, entrega al
encargado), se registra en el momento con `POST /dailyCash/:id/expenses`
(gasto con categoría, retiro sin categoría). Detalle en
[07-branches-daily-cash-billing.md](07-branches-daily-cash-billing.md)
§Gastos y retiros.

Solo la caja propia. El `expectedAmount` (cuánto debería haber) se
**recalcula en vivo** al cerrar con lo que entró en **esa** caja, no es un
contador que se va incrementando — así que no hace falta que el frontend lo
vaya llevando. Es **apertura + ventas + anticipos de pedidos −
devoluciones − gastos − retiros**, con el desglose en `salesAmount`,
`advancesAmount`, `refundsAmount`, `expensesAmount` y `withdrawalsAmount`, más
`giftCardSalesAmount` y `giftCardRefundsAmount` (gift cards vendidas y
devueltas en el turno, [18](18-gift-cards.md) §8). Una venta mixta reparte
su plata entre los medios. Da `409` si queda algo a medio cobrar (ventas
pendientes, un QR de anticipo o de gift card vivo); a la medianoche la caja se
cierra sola y queda el conteo pendiente (ver
[07-branches-daily-cash-billing.md](07-branches-daily-cash-billing.md)).

Registrar la forma de pago (`PUT /orders/:id/payment`) y confirmar a mano
(`POST /orders/confirm/:id`) pasan la venta a la caja de **quien lo hace**,
que también necesita la suya abierta.

## Consultar órdenes (MANAGER, CASHIER, ADMIN y SUPERVISOR)

```
GET /orders?limit=&page=&status=&type=&paymentType=&startDate=&endDate=&ci=&name=&orderId=
GET /orders/:id
GET /orders/export/exel        (A, S, M — genera un Excel, no JSON)
```
`ci`/`name`/`orderId` buscan por datos de facturación o por id (incluye
`inherited_id`, o sea encuentra también la orden nueva de una edición).
`paymentType=cash|card|qr|card_online` trae toda venta que **usó** ese medio
(sola o mixta) y `paymentType=mixed` las que combinaron varios
([19](19-payment-step-and-sale-edits.md) §7). El Excel ya no lista ventas
`pending` y sus totales son lo cobrado en el período (filas nuevas "TOTAL
GIFT CARD" y "TOTAL ANTICIPOS DE PEDIDOS").
ADMIN y SUPERVISOR pueden ver cualquier sucursal (con `?branchId=`);
MANAGER/CASHIER solo la suya, sin poder elegir otra.

### Quién hizo qué (detalle de la orden)

`GET /orders/:id` (staff) trae, además de la orden:

| Campo | Qué es |
|---|---|
| `createdBy` | quién la creó (en tienda, el que cobra) |
| `editedBy` | quién la editó |
| `cancelledBy` | quién la canceló (`null` si la canceló el sistema o el cliente web) |
| `sentBy` | quién la marcó despachada (online) |
| `paidAt` | cuándo se pagó (confirmación manual en tienda, QR o tarjeta) |
| `cancelledAt` | cuándo se canceló (`CANCELLED` o `CANCELLED_FOR_EDIT`) |
| `sentAt` | cuándo pasó a `SENT` vía `change-status` |
| `facturasAnteriores` | las otras facturas de la venta: reemplazadas al refacturar y las de versiones anteriores si se editó (ver [07](07-branches-daily-cash-billing.md)) |
| `facturaDesactualizada` | `true` = la `factura` mostrada es de antes de la última edición (también en el listado; ver [07](07-branches-daily-cash-billing.md) "Factura de una venta editada") |
| `editableUntil` | ISO: hasta cuándo (exclusivo) se puede empezar a editar o cancelar la venta cobrada (también en el listado; ver [19](19-payment-step-and-sale-edits.md) §6.0) |
| `amountDue` | Lo que falta cobrar de una venta `pending` (en una réplica, la diferencia); `null` si no está `pending` ([19](19-payment-step-and-sale-edits.md) §1) |
| `facturaAnulableHasta` | ISO: hasta cuándo (exclusivo) se puede anular la `factura` `VALIDADA` (o revertir la `ANULADA`) según el SIN; `null` si no aplica ([07](07-branches-daily-cash-billing.md)) |
| `editedAt` | réplica de una edición: cuándo se editó (su `createdAt` es el de la venta original) |
| `voidedQrIds` | QR anulados en el banco (cambio de forma de pago, edición cancelada): ya no se pueden pagar |

Los actores vienen como `{ id, name }` o `null`.

## Pagos por devolver (pagos en revisión)

> ⚠️ **Retirado el 31/10: esto no existe en el backend.** No construyas esta
> pantalla. Tarjeta ya tiene otra regla ([04](04-cart-checkout-payments.md)); el QR
> tardío sigue sin definir. Ver [14](14-changelog-2026-10.md).

A veces entra un pago que no se puede aplicar a su orden (QR o tarjeta). El dinero
se cobró, así que queda registrado para **devolverlo a mano**: la orden conserva
su estado, no descuenta stock ni se factura.

Un pago tardío sobre una orden online vencida **con stock** no llega acá: la orden
se confirma normal.

| `paymentReviewReason` | Qué pasó |
|---|---|
| `no_stock` | La orden online venció y ya no hay stock en la sucursal |
| `cancelled` | La orden se había cancelado antes del pago |
| `fedex_expired` | Orden FedEx vencida: su envío se cancela solo |
| `in_store_expired` | Venta en tienda vencida: el cajero ya la resolvió de otra forma |
| `amount_mismatch` | Tarjeta: se cobró un monto distinto al de la orden |

```
GET  /orders/payment-reviews?status=pending|resolved&branchId=&page=&limit=
GET  /orders/payment-reviews/:id
POST /orders/payment-reviews/:id/resolve   { "note": "Reembolso BNB, operación 123456" }
```

- **La lista** trae por defecto las pendientes, de la más nueva a la más vieja, con
  `meta.total` para un badge. Cada una trae `payment`, `billing`, `branch`,
  `customer`, `name_phone`, `email`, `paymentReviewAt`, `paymentReviewReason`,
  `paymentReviewResolvedAt`, `paymentReviewNote` y `paymentReviewResolvedBy`
  (`{ id, name }`). El detalle suma los `items`. Incluye órdenes que `GET /orders`
  no muestra, como vencidas y canceladas: usá estos endpoints, no `GET /orders/:id`
  (da `404` para una cancelada).
- **`resolve`** (solo ADMIN y SUPERVISOR) **no mueve dinero**: registra un
  reembolso ya hecho. La nota es obligatoria (vacía → `400`). Ya marcado → `409`;
  sin pago en revisión → `404`. Deshabilitá el botón mientras dure la request.
- **Pantalla sugerida**: lista "Pagos por devolver" con cliente, monto, medio de
  pago, motivo y botón "Marcar como devuelto" con nota. MANAGER y CASHIER la ven
  sin el botón, para poder responderle al cliente.

## Lado del cliente (storefront)

```
GET  /web-page/customers/order/:id                (ver una orden propia)
POST /web-page/customers/cancel/order/:id          (cancelar — solo si sigue PENDING)
```
Ver [08-customer-account.md](08-customer-account.md).
