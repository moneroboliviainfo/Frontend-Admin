# Sucursales, caja diaria y facturación

## Sucursales

Cada `Branch` puede tener (o no) datos de facturación SIAT asociados
(`SiatBranch`: CUIS/CUFD, código de sucursal SIN, razón social, dirección,
etc.). **Una sucursal sin `SiatBranch` activo no puede vender online** — no
aparece en `GET /web-page/branches` (el selector del checkout) y si se
intenta crear una orden online para esa sucursal igual, el backend la
rechaza (`400`) porque la venta se factura sola al confirmar el pago y sin
SIAT quedaría sin factura. **En tienda física sí se puede vender sin SIAT
configurado** (la venta queda, pero no se puede facturar hasta que se
configure).

```
GET  /branches                (A, S)  lista con datos SIAT — solo tiendas
GET  /branches?type=billing_only (A, S)  solo las sucursales "solo facturación"
GET  /branches/:id            (A, S)  tiendas y "solo facturación"
POST /branches                (A, S)
PATCH /branches/:id           (A, S)  incluye actualizar el bloque siatBranch
```
En el `PATCH`, el bloque `siatBranch` lleva **solo los campos editables**:
`codigoSucursal`, `name`, `alias`, `razonSocial`, `actividadEconomica`,
`address`, `departamento`, `municipio`, `telefono`, `active` (todos
opcionales). **No reenviar el objeto tal como vino del `GET`**: `id` y
`createdAt` son de solo lectura y el backend responde `400`
(`"siatBranch.property id should not exist"`). Lo mismo para la sucursal:
solo `name` y `active`.

```js
const { id, createdAt, ...siatBranch } = branch.siatBranch;
await api.patch(`/branches/${branch.id}`, { name, active, siatBranch });
```
No se puede desactivar (`active: false`) una sucursal con una caja abierta
ni con traslados en curso — `409 Conflict` hasta que se cierre la caja o se
reciban/anulen los traslados.

Cada sucursal trae `type: "store"`. La **bodega principal** también es una
`Branch` por dentro, pero **no aparece** en `GET /branches` ni en
`GET /web-page/branches`, y `GET /branches/:id` con su id da `404`. Se
consulta y renombra con `GET/PATCH /central-warehouse` (ver
[11-central-warehouse-and-branch-transfers.md](11-central-warehouse-and-branch-transfers.md)).

### Sucursales "solo facturación" (`type: "billing_only"`)

Sucursales con datos SIAT que **solo emiten facturas manuales**: no tienen
stock, ventas, caja ni traslados (hoy DASH 21 y ZARGA 701). Se crean o
convierten **por SQL** (la API no cambia el `type`).

- **No aparecen** en `GET /branches` sin parámetro ni en
  `GET /web-page/branches`: los selectores de stock, ventas, envíos y pedidos
  nunca las muestran. El admin las ve con `GET /branches?type=billing_only`
  y las edita (datos SIAT, activar/desactivar) con `GET`/`PATCH /branches/:id`.
- Se les pueden asignar **MANAGER y CASHIER** (`POST /users/staff`,
  `PATCH /users/:id` con su `branchId`). ⚠️ El selector de sucursal del
  formulario de usuarios no las ve si carga solo `GET /branches`: tiene que
  cargar también `GET /branches?type=billing_only`. `GET /users` trae
  `branch.type` de cada usuario.
- Su staff usa **todo lo de facturación SIAT** (`/facturacion`, `/paquetes`,
  `/catalogos`, `POST /codigos/verificar-nit`, eventos significativos de
  `/operaciones`, leer `/cafc`), limitado a su sucursal SIAT. Cualquier
  endpoint de stock, ventas, caja o traslados responde
  `403 Esta sucursal es solo de facturación: esta acción no está disponible para ella`
  (lo mismo si un admin manda `?branchId=<sucursal solo facturación>`).
- El login trae `branch.type`: con `"billing_only"`, mostrar solo el menú de
  facturación.

## Caja diaria (`dailyCash`)

**Caja por usuario** (desde el 3/11/2026): cada CASHIER y cada MANAGER abre,
cobra en y cierra **su propia** caja — el encargado es un cajero más, no
cierra ni cuenta cajas ajenas. En una sucursal puede haber varias abiertas a
la vez; un usuario, una sola. ADMIN/SUPERVISOR no tienen caja (solo leen el
historial).

**Sin caja abierta no se cobra**: crear una venta en tienda, elegir su forma
de pago (`PUT /orders/:id/payment`), confirmarla, cobrar un anticipo, generar
su QR o devolverlo, vender una gift card, generar su QR o anularla responden
`409 No tienes una caja abierta: ábrela para <acción>` (o
`409 Tu caja abierta (#N) es de otra sucursal: …`).

```
POST /dailyCash/open                                                (M, C)
{ "openingAmount": "200.00" }
→ DailyCash { id, status: "open", openedAt, openedBy: {id, name}, branch, ... }
  409 si ya tenés una abierta, o si tenés una caja cerrada automáticamente sin
  conteo (ver abajo)

GET /dailyCash/current                                              (M, C)
→ TU caja abierta (404 si no tenés), con `summary`: el resumen EN VIVO por
  medio de pago (ver abajo) — para mostrarlo ANTES de contar y cerrar — y
  `expenses`: sus gastos y retiros (ver "Gastos y retiros")

POST /dailyCash/:id/close                                           (M, C, solo la propia)
{ "closingAmount": "1090.00", "closingNote?": "Faltante de 10 Bs" }
  closingAmount = SOLO el efectivo contado en el cajón
→ DailyCash { status: "closed", cashAmount, cardAmount, qrAmount,
               expensesAmount, withdrawalsAmount,
               expectedCashAmount, closingAmount, closedBy,
               salesAmount, advancesAmount, refundsAmount,
               giftCardSalesAmount, giftCardRefundsAmount, expectedAmount,
               expenses: [...], ... }
```

Las respuestas de una caja (`open`, `close`, `count`, `pending-count`,
`current`) traen `expenses` (sus gastos y retiros, también los anulados). El
historial (`/mine`, `GET /dailyCash`) trae solo los totales
`expensesAmount`/`withdrawalsAmount`; el detalle, con
`GET /dailyCash/:id/expenses`.

### Totales por medio de pago

Lo que ve el cajero al cerrar. Cada medio = ventas + anticipos − devoluciones
\+ gift cards vendidas − gift cards devueltas de esa caja (la tarjeta del POS
y la online van juntas; las devoluciones son siempre en efectivo).

**Pagos mixtos:** una venta pagada con varios medios suma **cada parte en su
medio** (`cashPaid`/`cardPaid`/`qrPaid` de la venta), no todo en uno. Lo
pagado **con** gift card no suma en ningún medio: esa plata entró al vender
la gift card.

| Campo (guardado al cerrar) | Qué es |
|---|---|
| `cashAmount` | total en **efectivo** |
| `cardAmount` | total con **tarjeta** |
| `qrAmount` | total por **QR** |
| `expensesAmount` | gastos pagados con el efectivo del cajón |
| `withdrawalsAmount` | retiros de efectivo (depósito al banco, entrega al encargado…) |
| `expectedCashAmount` | **efectivo que tiene que haber en el cajón** = apertura + `cashAmount` − `expensesAmount` − `withdrawalsAmount` |
| `closingAmount` | lo que contó el cajero — **solo efectivo** |

**Sobrante / faltante = `closingAmount − expectedCashAmount`** (el front lo
calcula). La tarjeta y el QR no se cuentan en el cajón: se controlan contra
los vouchers / el banco. En cajas cerradas antes del 7/11/2026 estos campos
vienen `null` (ahí el conteo se comparaba con `expectedAmount`);
`expensesAmount`/`withdrawalsAmount` vienen `null` en las cerradas antes del
8/11/2026 (mostrar 0).

En la caja **abierta**, `GET /dailyCash/current` trae lo mismo calculado en
vivo, con el detalle por concepto:

```json
"summary": {
  "sales":    { "cash": "700.00", "card": "300.00", "qr": "150.00", "total": "1150.00" },
  "advances": { "cash": "80.00",  "card": "0.00",   "qr": "50.00",  "total": "130.00" },
  "refunds":  { "cash": "50.00",  "card": "0.00",   "qr": "0.00",   "total": "50.00" },
  "giftCardSales":   { "cash": "300.00", "card": "0.00", "qr": "0.00", "total": "300.00" },
  "giftCardRefunds": { "cash": "0.00",   "card": "0.00", "qr": "0.00", "total": "0.00" },
  "byMethod": { "cash": "1030.00", "card": "300.00", "qr": "200.00", "total": "1530.00" },
  "expenses": "30.00",          // gastos
  "withdrawals": "500.00",      // retiros
  "expectedCash": "700.00",     // apertura (200) + byMethod.cash − gastos − retiros
  "expected": "1200.00"         // apertura + todo − gastos − retiros (= expectedAmount)
}
```

`giftCardSales` = gift cards vendidas en esta caja (por su medio);
`giftCardRefunds` = gift cards anuladas cuya plata salió de esta caja
(siempre en efectivo). Ya están sumadas/restadas en `byMethod`,
`expectedCash` y `expected`: mostrarlas como líneas aparte del detalle.

`byMethod.cash` es lo que **entró** en efectivo; los gastos y retiros se
restan aparte. Lo que se compara con el conteo es `expectedCash`.

### Gastos y retiros

Salidas de efectivo del cajón que no son ventas ni devoluciones. Se restan
del efectivo esperado (`expectedCashAmount`) y del `expectedAmount`. Hay dos
tipos:
- **`expense` (gasto)**: transporte, limpieza, insumos, almuerzo… Lleva
  `category`: `transport` | `cleaning` | `supplies` | `food` | `other`.
- **`withdrawal` (retiro)**: se saca plata del cajón (depósito al banco,
  entrega al encargado). **No** lleva `category`.

Los registra **solo el dueño de la caja**, en dos momentos:
- con su caja **abierta**: durante el turno, en el momento del gasto, o en la
  pantalla de cierre antes de contar;
- en una caja **cerrada sola a la medianoche** que todavía espera su conteo
  (`countPending: true`): en la pantalla de conteo, para cargar lo que se
  olvidó. El `expectedCashAmount` de esa caja se recalcula.

Con la caja ya contada o cerrada a mano: `409`.

```
POST /dailyCash/:id/expenses                                        (M, C, solo la propia)
{ "type": "expense", "category": "transport",
  "amount": "25.50", "description": "Taxi para llevar mercadería" }
{ "type": "withdrawal", "amount": "500.00", "description": "Depósito al banco" }
→ { id, type, category, amount, description, createdAt, voidedAt: null,
    dailyCashId, createdById, createdBy: { id, name } }
  400: gasto sin categoría, retiro con categoría, monto ≤ 0 o con más de 2
       decimales, descripción vacía (máx. 500)
  409: el monto supera el efectivo que tiene que haber en la caja; o la caja
       ya no admite gastos

DELETE /dailyCash/:id/expenses/:expenseId                           (M, C, solo la propia)
→ el movimiento con voidedAt (se ANULA, no se borra: deja de restar)
  mismas condiciones que registrarlo; 409 si ya estaba anulado

GET /dailyCash/:id/expenses                                         (A, S, M, C)
→ [movimiento, ...] de esa caja, también los anulados (voidedAt != null),
  por fecha. CASHIER: solo de sus cajas; MANAGER: las de su sucursal;
  ADMIN/SUPERVISOR: cualquiera (otra → 404)
```

Después de registrar o anular, volvé a pedir la caja (`current` o
`pending-count`) para mostrar el esperado actualizado. Los anulados se
muestran tachados o se ocultan, pero no suman.

El resumen en vivo no incluye la plata que llegó tarde a la sucursal (un
pago QR/tarjeta cuya caja ya había cerrado): esa entra recién en el cierre,
así que el cierre puede traer algo más que el último `summary`.

**El cierre a mano se rechaza (`409`) si en la caja queda algo a medio
cobrar** — el mensaje dice qué y con qué número:
- ventas en tienda `PENDING` sin vencer (cobrarlas o cancelarlas):
  `409 No se puede cerrar la caja: ventas por cobrar #812, #100 (edición) (cóbralas o cancélalas)`.
  `#100 (edición)` = la diferencia de una edición de la venta #100 cuyo pago
  ya se registró en esta caja (`PUT /orders/:id/payment`) pero no se
  confirmó: cobrarla, o cancelar la edición;
- un QR de anticipo de pedido generado desde esta caja, sin pagar y sin
  vencer (esperar el pago o que venza);
- un QR de gift card generado desde esta caja, sin pagar y sin vencer:
  `409 No se puede cerrar la caja: hay QR de gift cards sin pagar #12 (espera el pago o que venzan)`
  — esperar, o descartar la gift card (`POST /gift-cards/:id/cancel`, ver
  [18](18-gift-cards.md) §2.3).

Una edición a medias **no** traba el cierre mientras nadie haya registrado el
pago de la diferencia (la réplica todavía no tiene caja): la venta original
sigue valiendo y su plata está en el cajón.

`expectedAmount` se calcula **en el momento del cierre** con lo que entró en
**esta** caja, no es un contador que el frontend tenga que llevar:

**`expectedAmount` = apertura + `salesAmount` + `advancesAmount` − `refundsAmount` + `giftCardSalesAmount` − `giftCardRefundsAmount` − `expensesAmount` − `withdrawalsAmount`**

| Campo | Qué suma |
|---|---|
| `salesAmount` | ventas in-store vigentes de esta caja, por lo **cobrado en caja**: sin la parte del anticipo de un pedido ni lo pagado con gift card; en una venta editada, cada versión lo que se cobró en ella |
| `advancesAmount` | anticipos de pedidos cobrados en esta caja (un anticipo QR: en la caja de quien generó el QR) |
| `refundsAmount` | devoluciones de anticipos pagadas desde esta caja (siempre en efectivo) |
| `giftCardSalesAmount` | gift cards vendidas en esta caja (una por QR: en la caja de quien generó el QR) |
| `giftCardRefundsAmount` | gift cards anuladas cuya plata se devolvió desde esta caja (siempre en efectivo) |

`giftCardSalesAmount`/`giftCardRefundsAmount` vienen `null` en las cajas
cerradas antes de que existieran (mostrar 0).

En qué caja entra cada cobro:
- **Venta en tienda**: en la de quien la crea. **Elegir la forma de pago**
  (`PUT /orders/:id/payment`) la pasa a la caja de quien la elige, y
  **confirmarla a mano** (`POST /orders/confirm/:id`) a la de **quien
  confirma** (es quien recibe la plata). Las que se confirman solas por QR
  quedan en la de quien eligió la forma de pago.
- **Editar** una venta (modelo nuevo, ver
  [19](19-payment-step-and-sale-edits.md) §6): **cada versión guarda su
  propia plata en su propia caja**. La original, lo que se cobró al venderla;
  la réplica, **solo la diferencia**, en la caja de quien la cobra. Una
  edición **sin diferencia** no pide caja ni mueve plata. Deshacer una
  edición tampoco toca la caja.
- **Cancelar** una venta es **corregir un error de registro** (no se
  devuelve plata): lo puede hacer cualquier cajero o encargado, sin caja
  abierta. La venta deja de sumar en la caja donde estaba (todas sus
  versiones, si estaba editada). Si esa caja sigue abierta, su esperado se
  corrige; si ya cerró, su cierre no cambia y el descuadre lo explica la
  corrección (`editedBy`/`cancelledBy` en la venta).
- **Gift card**: la venta, en la caja de quien la vende (por QR, de quien
  generó el QR); la anulación, en la de **quien anula** (cualquier tienda).
- **Anticipo / devolución** de un pedido: en la de quien cobra / devuelve.
- **Plata que llega con su caja ya cerrada** (un QR o tarjeta que se paga
  tarde, un anticipo QR pagado después del cierre): entra en el **próximo
  cierre de esa sucursal**, de cualquier cajero.

`expectedAmount` mezcla todos los medios: el conteo del cajón se compara con
`expectedCashAmount`, no con este. En cajas cerradas antes del 10/2026 los
tres campos del desglose vienen `null`.
Detalle de anticipos en [13-prepaid-branch-requests.md](13-prepaid-branch-requests.md).

> Una venta **editada** cuenta por lo cobrado en cada versión, con su medio
> real (`cashPaid`/`cardPaid`/`qrPaid` de cada una). Las ediciones viejas
> (antes de diciembre 2026) se completaron al arrancar para que sus cajas
> den lo mismo que antes.

### Cierre automático a la medianoche y conteo pendiente

Una caja que sigue abierta a las **00:00 (hora de Bolivia)** se cierra sola:
`autoClosed: true`, `closedBy: null`, los totales calculados (`cashAmount`,
`cardAmount`, `qrAmount`, `expectedCashAmount`, `expectedAmount`…), pero
`closingAmount: null` — nadie contó la plata. Viene con
`countPending: true`. Su dueño **está obligado a registrar el conteo**: hasta
hacerlo no puede abrir otra caja (y sin caja no puede vender).

```
GET /dailyCash/pending-count                                        (M, C)
→ tu caja cerrada automáticamente que espera conteo, o null
  (mostrala al entrar al POS, antes de "Abrir caja")

POST /dailyCash/:id/count                                           (M, C, solo la propia)
{ "closingAmount": "1090.00", "closingNote?": "..." }   // solo el efectivo contado
  (en la pantalla, mostrar los totales por medio y expectedCashAmount de esa
  caja, y dejar cargar antes los gastos/retiros olvidados con
  POST /dailyCash/:id/expenses: recalculan expectedCashAmount)
→ DailyCash { closingAmount, countedAt, countPending: false, ... }
  409 si esa caja no se cerró sola o ya se contó
```

### Historial

**Mis cajas** (cajero o encargado, el usuario sale de la sesión):

```
GET /dailyCash/mine?limit=&page=&status=open|closed                         (M, C)
→ { data: DailyCash[], meta } — solo las cajas del usuario logueado, con la
  misma información que el historial del admin (totales por medio de pago,
  desglose, conteo, autoClosed/countPending…)
```
No acepta `userId` ni `branchId` (mandarlos da `400`). ADMIN/SUPERVISOR no
tienen caja: `403`.

**Historial de la sucursal / de todas** (admin, supervisor, encargado):

```
GET /dailyCash?limit=&page=&status=open|closed&userId=&branchId=(solo A/S)   (A, S, M)
```
MANAGER siempre ve las de su sucursal; ADMIN/SUPERVISOR filtran con
`?branchId=` o ven todas. `?status=open` = las cajas abiertas ahora (una por
cajero); `?userId=` = las de un usuario. Cada caja trae `openedBy`/`closedBy`
como `{ id, name }`, `autoClosed`, `countedAt` y `countPending`.

**Excel de cajas** (solo admin y supervisor):

```
GET /dailyCash/export/exel?branchId=&status=open|closed&userId=&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD   (A, S)
→ archivo cajas.xlsx (descargar como blob, igual que GET /orders/export/exel)
```
- Todos los filtros son opcionales. Sin `branchId` = **todas las sucursales**.
- `startDate`/`endDate` filtran por la **fecha de apertura** de la caja (días
  de Bolivia, ambos incluidos). Solo `startDate` = ese día; solo `endDate` =
  hasta ese día. `startDate` posterior a `endDate` → `400`.
- Hoja **Cajas**: una fila por caja (sucursal, cajero, fechas, estado, quién
  la cerró, apertura, ventas, anticipos, devoluciones, **gift cards
  vendidas, gift cards devueltas**, efectivo / tarjeta / QR,
  gastos, retiros, efectivo esperado, contado, **diferencia** —faltante en
  rojo, sobrante en verde—, total esperado y nota) + fila **TOTAL**. Las cajas
  **abiertas** salen con sus montos calculados en vivo ("Abierta (en vivo)");
  las cerradas, con lo guardado al cerrar. Las cerradas antes de que existiera
  el desglose tienen esas celdas vacías.
- Hoja **Gastos y retiros**: el detalle de los movimientos de esas cajas; los
  anulados salen tachados y no suman.
- La columna Tarjeta junta la tarjeta del POS y la online (así se guarda en
  la caja).

No se puede **deshabilitar** a un usuario ni **cambiarlo de sucursal** con su
caja abierta: `PATCH /users/:id` → `409 … tiene una caja abierta (#N)`.

## Datos de facturación del cliente (`billing`)

```
GET  /billing/:ci      (M, C)   busca por CI/NIT, para autocompletar en el POS
POST /billing          (M, C)   crear/actualizar un registro
```
`ci`, `codigoTipoDocumentoIdentidad` son obligatorios; `name`, `phone`,
`email`, `complemento` opcionales. Estos mismos campos son los que se mandan
embebidos en `billing` al crear cualquier orden (in-store u online) — no
hace falta llamar `POST /billing` aparte si ya lo mandás en la creación de
la orden, el backend lo crea/actualiza solo.

## Facturación (SIAT)

Dos niveles:

### Nivel orden (lo que usa el frontend de ventas)
```
POST /orders/:orderId/facturar                (A, S, M, C)
POST /orders/:orderId/facturar-contingencia    (A, S, M, C)
```
Emite la factura para una orden específica, **siempre desde la sucursal de
la venta**. MANAGER/CASHIER solo facturan ventas de su sucursal (otra →
`403`); ADMIN/SUPERVISOR, cualquier venta, sin mandar `?branchId=` (no crean
ni cobran ventas, pero sí facturan). Falla si la orden ya tiene factura o no
tiene `billing`. Además:

- **Solo ventas cobradas**: en tienda `sent`; online `paid` o `sent`. Otra
  orden → `400 La venta #N está <estado>: solo se facturan ventas cobradas (...)`;
  una versión ya reemplazada → `400 Esta versión de la venta #N ya se reemplazó por una edición: factura la versión vigente`;
  una venta con una edición en curso → `400 La venta #N tiene una edición en curso: cóbrala o cancélala antes de facturar`.
- **Venta editada** → ver "Factura de una venta editada" abajo.

**Factura de una venta editada.** Editar una venta **no toca su factura**:
la de antes de la edición sigue viva y la venta la muestra en `factura` con
**`facturaDesactualizada: true`** (en `GET /orders`, `GET /orders/:id` y el
detalle del cliente). Pasa con **cualquier** edición, aunque el total no
cambie: pueden cambiar los productos o los medios de pago. `false` = la
factura mostrada es de la versión vigente (o no hay factura).

Solo **si el cliente pide la factura de la venta editada**:
1. Anular la factura vieja: `POST /facturacion/facturacion/anulacion` con
   body `{ "facturaId": <factura.id>, "codigoMotivo": 1 }` (el campo se llama
   `facturaId`, no `id`). Después de anularla, **la venta la sigue mostrando**
   en `factura` (ahora `ANULADA`, todavía con `facturaDesactualizada: true`),
   igual que una venta sin editar: desde ahí se elige **volver a facturar**
   (paso 2) **o revertir la anulación** (`POST /facturacion/facturacion/reversion`
   con `{ "facturaId" }`).
2. Facturar la venta editada: `POST /orders/:id/facturar` con el `id` de la
   **versión vigente** (el `id` de la fila del listado, no el número
   `inherited_id`). La factura nueva es por **la venta entera**: los items de
   la versión vigente, con el método de pago de todo lo cobrado (la venta
   original + las ediciones) y la gift card de todas las versiones.
3. Volver a pedir la venta: `factura` es la nueva, `facturaDesactualizada`
   pasa a `false` y la vieja aparece en `facturasAnteriores`. Desde ese
   momento la vieja **no se puede revertir**: `400 No se puede revertir la
   anulación de la factura X: la venta #N ya tiene la factura F (…)` (serían
   dos facturas válidas por la misma venta). Vale para cualquier versión de
   la venta, también si se intenta desde el panel SIAT.

Si se intenta el paso 2 sin el 1 → `400 La venta #N ya tiene la factura F (VALIDADA, de antes de la edición): anúlala antes de facturar la venta editada`.
Una factura **REVERTIDA** no se puede volver a anular: esa venta editada no
se puede volver a facturar (`400 … una factura revertida no se puede volver a anular…`).
Una factura de contingencia que espera el paquete (`PENDIENTE`/`ENVIADA`/`OBSERVADA`)
también cuenta como viva: esperar su resultado. Si el paso 2 falla después
de anular, la vieja se puede revertir (`/facturacion/facturacion/reversion`)
o reintentar el paso 2.

**Plazo del SIN para anular** (regla del SIN, no del backend): una factura
se puede anular hasta el **día 9 del mes siguiente** a su emisión (factura
del 3/12 o del 31/12 → hasta el 9/1). Pasado eso, SIAT rechaza la anulación
y el paso 1 falla con su mensaje: no hay forma de refacturar desde el
sistema (el contribuyente tiene que hacer el trámite ante el SIN; lo decide
el contador). `GET /orders` y `GET /orders/:id` traen
**`facturaAnulableHasta`** (ISO) para la `factura` mostrada: el instante en
que vence ese plazo (**exclusivo**: el inicio del día 10 en Bolivia; para
mostrar "hasta el 9/1", restar 1 ms y formatear en hora de Bolivia). Viene
con la factura `VALIDADA` (anular) o `ANULADA` (revertir: fuentes
secundarias dan el mismo plazo, sin confirmar en el texto oficial); `null`
en cualquier otro caso. Usarlo en vez de calcularlo en el front.

Errores de facturar una versión que no es la vigente:
- `400 Esta versión de la venta #N ya se reemplazó por una edición: factura la versión vigente`
  (una versión `completed_edition`: usar el `id` de la fila del listado).
- `400 La venta #N tiene una edición en curso: cóbrala o cancélala antes de facturar`
  (la venta `cancelled_for_edit`, con `pendingEdit`).
- Una réplica `pending` (diferencia sin cobrar) tampoco se factura: `400 … está pending: solo se facturan ventas cobradas`.
Las ventas **web** editadas tampoco se facturan solas: la factura automática
se salta una venta cuya factura de antes de la edición sigue viva.
- `usuario`, `descuentoAdicional` y `montoGiftCard` del body **se ignoran**:
  en la factura figura el usuario logueado, el monto es lo cobrado en la
  orden (sale de sus items) y `montoGiftCard` y `descuentoAdicional` los
  calcula el backend (ver abajo).

**Gift card y pagos mixtos en la factura** (nada que mandar desde el front):
- Lo pagado con gift card va en `montoGiftCard` (ya pagó el IVA al venderse
  la gift card): la factura sigue siendo por el total, pero el IVA es sobre
  el resto. El PDF agrega las líneas **"(-) MONTO GIFT CARD"** y **"MONTO A
  PAGAR"** (solo si se usó gift card).
- Si la gift card tiene **bono**, la parte de bono de lo usado va como
  **descuento adicional** (`descuentoAdicional`) y no en `montoGiftCard`: una
  de 500 + 50 usada entera → descuento 50, `montoGiftCard` 500. Ver
  [18](18-gift-cards.md) §10.1.
- `codigoMetodoPago` es el código SIAT de la **combinación** de medios con
  que se pagó: p. ej. `1` efectivo, `2` tarjeta, `7` QR (SIAT lo llama
  transferencia bancaria), `27` gift card,
  `10` efectivo + tarjeta, `35` efectivo + gift card… (hasta 3 medios). El
  datáfono del POS se factura como efectivo (SIAT pide el número de tarjeta
  para "tarjeta"); el anticipo de un pedido retirado cuenta con el medio con
  que se pagó el anticipo. La tarjeta online sale como "tarjeta" con su
  número también en una venta web editada (el número se toma del cobro de
  cualquier versión).
- La **gift card** misma tiene su propia factura de emisión (al venderla),
  ver [18](18-gift-cards.md) §6.
- `branchId` del body **no hace falta y se ignora**: se factura desde la
  sucursal del usuario logueado.

**Refacturar** (mismo endpoint): si la factura actual de la orden está
**ANULADA** o **RECHAZADA**, se emite una nueva que la reemplaza. En el body
podés corregir los datos del cliente: `nombreRazonSocial`, `numeroDocumento`,
`complemento`, `codigoTipoDocumentoIdentidad`, `numeroTarjeta`, `emails` (si
no los mandás, se usan los del `billing` de la orden). Con la factura en
cualquier otro estado → `400 La venta #N ya tiene la factura F (id X, estado E)`.
Si la emisión falla, la factura anterior sigue ligada a la orden (nada queda
a medias).

**Historial**: `GET /orders/:id` (staff) trae `facturasAnteriores`: todas
las facturas de la venta (de todas sus versiones, si se editó) menos la que
se muestra en `factura` — las reemplazadas al refacturar y las de versiones
anteriores (anuladas, o la viva que quedó desactualizada):
`{ id, numeroFactura, cuf, estado, fechaEmision, montoTotal, nombreRazonSocial, numeroDocumento, ordenOriginalId }`.
El PDF de cada una sale por su `id` (endpoint de abajo).

### Estados de la factura y qué se puede hacer

| Estado | ¿Vigente? | Acciones |
|---|---|---|
| `VALIDADA` | Sí | Anular (`/facturacion/facturacion/anulacion`; A, S, M, C — M/C solo facturas de su sucursal) |
| `ANULADA` | No | **O** refacturar la orden, **o** revertir la anulación (`/facturacion/facturacion/reversion`) — excluyentes: refacturada, ya no se revierte |
| `REVERTIDA` | **Sí** (mostrala como válida) | Ninguna: es definitiva, no se puede volver a anular ni refacturar |
| `RECHAZADA` | No | Refacturar la orden |
| `OBSERVADA` | — | Por ahora ninguna (pendiente conocido del backend) |

Anular una factura que no está `VALIDADA` → `400` con el motivo.

La factura de **emisión de una gift card** no se anula desde
`/facturacion/facturacion/anulacion`:
`400 La factura N es de la gift card #G: se anula anulando la gift card (POST /gift-cards/G/void)`.
Anular la gift card anula su factura y devuelve la plata. Tampoco se revierte
la anulación de la factura de una gift card ya anulada (`400`).

**Venta online: se factura sola.** Al confirmarse el pago (webhook QR o
Cybersource), el backend dispara la facturación automáticamente
(fire-and-forget, no bloquea la respuesta del webhook). Si falla (datos
faltantes, SIAT caído), la orden queda `PAID` sin factura y **no hay
reintento automático** — se factura a mano después con el endpoint de
arriba.

**Venta in-store: manual siempre.** El cajero/manager decide cuándo facturar
llamando el endpoint de arriba.

### Nivel SIAT bajo nivel
Todo bajo `/facturacion`, `/cafc`, `/catalogos`, `/codigos`, `/paquetes`,
`/operaciones` — facturas manuales, listado, anular/revertir, contingencia,
paquetes, catálogos, CUIS/CUFD, puntos de venta. La mayoría lo usan también
**MANAGER y CASHIER**, limitados a su sucursal SIAT (y es lo único que usa
el staff de una sucursal "solo facturación"); CUIS/CUFD, puntos de venta y
crear/editar CAFC siguen siendo ADMIN + SUPERVISOR. Detalle endpoint por
endpoint en [02](02-roles-and-permissions.md) y
[10](10-siat-low-level.md).

### PDF de la factura
`GET /facturacion/facturacion/:id/representacion-grafica` devuelve el PDF
(`application/pdf`). Todos los roles: MANAGER/CASHIER solo los de su
sucursal SIAT (otra → `404`). Además el cliente recibe la factura por email
al momento de facturar.
