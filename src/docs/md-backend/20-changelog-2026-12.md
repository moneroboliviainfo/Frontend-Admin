# Cambios en `develop` — diciembre de 2026

De lo más nuevo a lo más viejo. Todo lo de diciembre sale en el **mismo
despliegue**: cada sección suma sobre la anterior (la del 1/12 es la base).

## 4 de diciembre — factura anulada de una venta editada, `amountDue` y `facturaAnulableHasta`

### Qué cambió

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Después de anular la factura vieja de una venta editada, la venta **la sigue mostrando** en `factura` (`ANULADA`, `facturaDesactualizada: true`), como una venta sin editar: desde ahí "Volver a facturar" o "Revertir anulación". Antes quedaba `factura: null` y no se podía revertir desde la venta | Mostrar "Revertir anulación" con la `factura` `ANULADA` también en ventas editadas | [07](07-branches-daily-cash-billing.md) "Factura de una venta editada" |
| 2 | Revertir una anulación cuando **otra versión** de la venta ya tiene una factura válida → **`400 No se puede revertir la anulación de la factura X: la venta #N ya tiene la factura F (…)`**. Antes dejaba dos facturas válidas por la misma venta. Vale también desde el panel SIAT | Mostrar el `400` | [07](07-branches-daily-cash-billing.md) "Factura de una venta editada" |
| 3 | Nuevo **`amountDue`** en `GET /orders` y `GET /orders/:id`: lo que falta cobrar de una venta `pending` = `totalPrice − advanceApplied − editCredit` (en una réplica, la diferencia: el mismo número que `pendingEdit.amountDue`); `null` si no está `pending` | Usarlo al cobrar una réplica en vez de calcular `totalPrice − editCredit` (que se olvida del anticipo de un pedido) | [19](19-payment-step-and-sale-edits.md) §1 |
| 4 | Nuevo **`facturaAnulableHasta`** en `GET /orders` y `GET /orders/:id`: plazo del SIN para anular la `factura` mostrada (día 9 del mes siguiente a la emisión; instante exclusivo = inicio del día 10 en Bolivia). Viene con la factura `VALIDADA` (anular) o `ANULADA` (revertir); si no, `null` | Usarlo en vez de calcular el día 9 en el front | [07](07-branches-daily-cash-billing.md) "Factura de una venta editada" |

Aclaración de los docs (no es un cambio): el body de anular y de revertir
lleva **`facturaId`**, no `id` — `{ "facturaId", "codigoMotivo" }` para
anular, `{ "facturaId" }` para revertir.

### Checklist del front

- [ ] "Revertir anulación" también en una venta editada con la `factura`
      `ANULADA`; mostrar el `400` si ya tiene otra factura.
- [ ] Cobro de una réplica: `amountDue` de `GET /orders/:id`.
- [ ] Plazo para anular / revertir: `facturaAnulableHasta`.

### Respuesta a "Edición y facturación de una venta — qué hace el admin"

Revisamos el documento del admin (3/12) contra el backend. Casi todo
coincide; esto es lo que hay que ajustar en el front:

| # | Dónde | Hoy en el admin | Cómo es en el backend |
|---|---|---|---|
| 1 | Anular / revertir factura | body `{ id, codigoMotivo }` | El campo es **`facturaId`**: `{ "facturaId", "codigoMotivo" }` para anular, `{ "facturaId" }` para revertir. Con `id` → `400` |
| 2 | Polling del QR | `GET /payments/verify/:paymentId` | Es el **id de la orden** que se cobra (al cobrar una diferencia, el id de la réplica = `pendingEdit.id`) |
| 3 | "Seguir editando" (`cancelled_for_edit`) | se muestra si `now < editableUntil` | **Con `pendingEdit`**: no mostrarlo — el `PATCH` da `409 … ya tiene una edición sin cobrar`; solo "Cobrar la diferencia" y "Deshacer". **Sin `pendingEdit`**: mostrarlo **sin mirar `editableUntil`** (el backend no aplica el plazo a una edición ya empezada; las ventas trabadas del sistema anterior solo se terminan guardando una edición) |
| 4 | Ocultar "Editar" por FedEx | solo con guía FedEx emitida | El backend rechaza **toda** venta web FedEx (`type: online` sin `shipment`), tenga guía o no |
| 5 | "Facturar" | `sent`, o `paid` solo con `card_online` | En tienda `sent`; en la web `paid` o `sent` **con cualquier medio** (QR incluido: si la factura automática falló, hay que poder reintentarla) |
| 6 | "Cancelar Orden" por factura | oculto con `VALIDADA`/`PENDIENTE`/`REVERTIDA` | Esa regla es del front (el backend no la aplica). Si se mantiene, usar "factura viva" = cualquier estado salvo `ANULADA`/`RECHAZADA` (incluye `ENVIADA`/`OBSERVADA` de contingencia) |

Lo que el admin pedía y ya está (tabla de arriba):

- **`amountDue`** en `GET /orders/:id` de una réplica `pending` (y de
  cualquier venta `pending`). No calcular `totalPrice − editCredit`: falta
  restar `advanceApplied` (venta que retira un pedido cobrado).
- **`facturaAnulableHasta`**: usarlo en vez del cálculo del día 9 en el
  front.
- **"Revertir anulación" en una venta editada**: después del paso 1 de
  "Anular y volver a facturar", la venta sigue mostrando la factura
  (`ANULADA`), así que la condición del admin ("factura `ANULADA` y venta no
  `cancelled_for_edit`") ya funciona igual que en una venta sin editar.
  Volver a facturar y revertir son **excluyentes**: emitida la nueva, la
  vieja no se revierte (`400`); revertida la vieja (`REVERTIDA`), no se puede
  volver a anular ni facturar la venta.
- El resto del documento (números de venta, casos A–D, factura en dos pasos,
  sección 7) coincide con el backend.

## 3 de diciembre — factura de una venta editada y plazo para editar o cancelar

### Qué cambió

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | **Factura de una venta editada**: editar **no toca la factura**; la venta muestra la de antes de la edición con **`facturaDesactualizada: true`** (cualquier edición, también sin diferencia). Se busca en **toda la cadena** (antes solo en la original: una edición de una edición podía salir "sin factura"). Si el cliente pide la factura nueva: anular la vieja y `POST /orders/:id/facturar` de la versión vigente. Una factura de contingencia esperando el paquete (`PENDIENTE`/`ENVIADA`/`OBSERVADA`) ahora también cuenta como viva (antes se podía emitir una segunda). `facturasAnteriores` = todas las otras facturas de la venta. Mensajes de facturar con el número de venta; facturar una versión `completed_edition` o una venta `cancelled_for_edit` → `400` que dice cuál facturar. Anular la vieja solo se puede hasta el **día 9 del mes siguiente** a su emisión (regla del SIN; después SIAT la rechaza). `POST /orders/cancel/:id` sobre una venta con edición en curso → **`409`** (antes `404`). La factura automática web salta las ventas editadas ya facturadas | Aviso "Factura de antes de la edición" + botón "Facturar venta editada" (anular → facturar) solo a pedido del cliente; mostrar el `409` de cancelar | [07](07-branches-daily-cash-billing.md) "Factura de una venta editada", [19](19-payment-step-and-sale-edits.md) §6.8 |
| 2 | ⚠️ **Plazo para editar o cancelar una venta**: nuevo **`saleEditDays`** en `GET/PATCH /settings` (A/S edita; entero 0–365, **por defecto 10**; 0 = solo el mismo día). Una venta cobrada (`sent`/`paid`) se puede empezar a editar **o cancelar** hasta ese día después de su fecha, hasta las 23:59 de Bolivia; vale para todas las ventas, también las ya hechas. `GET /orders` y `GET /orders/:id` traen **`editableUntil`** (instante exclusivo en que deja de poder editarse/cancelarse). Pasado el plazo, `edit-reprice`, `PATCH /orders/:id` y `cancel-for-edit` → **`409 El plazo para editar la venta #N venció el DD/MM/AAAA (X días desde la venta)`**; `POST /orders/cancel/:id` → **`409 El plazo para cancelar la venta #N venció el …`** (antes se podía cancelar siempre). Una venta `pending` y una edición ya en curso no lo miran | Campo "Días para editar o cancelar una venta" en la configuración; ocultar "Editar" y "Cancelar venta" con `now ≥ editableUntil`; mostrar los `409` | [19](19-payment-step-and-sale-edits.md) §6.0 |
| 3 | Una venta **web pagada con tarjeta y editada** se facturaba como **efectivo** (el número de tarjeta quedaba en la orden original); ahora sale **tarjeta** con su número | Nada | [07](07-branches-daily-cash-billing.md) §Facturación |

### Qué se rompe

- ⚠️ **Cancelar una venta cobrada** de hace más de `saleEditDays` días (10 por
  defecto) ahora es `409` (#2).
- ⚠️ **Cancelar una venta con edición en curso** es `409` en vez de `404`
  (#1).

### Checklist del front

- [ ] Venta con `facturaDesactualizada: true`: aviso "La factura es de antes
      de la edición" y, solo si el cliente la pide, anular la vieja y facturar
      la versión vigente (07). Plazo para anular: `facturaAnulableHasta`
      (4/12). Con la vieja ya `ANULADA`: "Volver a facturar" o "Revertir
      anulación".
- [ ] "Cancelar venta" con `pendingEdit`: cancelar la edición primero (o
      mostrar el `409`).
- [ ] Plazo para editar o cancelar: "Editar" y "Cancelar venta" solo con
      `now < editableUntil`; mostrar los `409` de plazo vencido; campo
      `saleEditDays` en la configuración (A/S).

## 2 de diciembre — una venta editada se muestra como una sola

### Qué cambió

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | **Una venta editada se muestra como una sola**: en `GET /orders` y `GET /orders/:id`, la réplica sin cobrar no sale suelta (va como **`pendingEdit: { id, totalPrice, amountDue, expiresAt }`** en la venta que corrige) y `cashPaid`/`cardPaid`/`qrPaid`/`giftCardApplied` de la versión vigente son los de **toda la venta**. "Mis órdenes" del cliente sin versiones `completed_edition`. Las respuestas de las acciones (crear, pagar, confirmar, `PATCH`) siguen con la plata de esa orden | Número = `inherited_id ?? id` (como ya hace el front). Botones "Cobrar edición"/"Cancelar edición" con `pendingEdit.id` | [19](19-payment-step-and-sale-edits.md) §6.8 |
| 2 | **El número de venta en todos lados**: los **mensajes de error** nombran la venta por su número ("La venta #100…") y la réplica sin cobrar como **"La edición de la venta #100…"** (cobrar, confirmar, QR, cancelar edición, editar; el cierre de caja la lista `#100 (edición)`). Campos nuevos: kardex **`saleId`**; consumos de una gift card **`order.saleId`**, **`order.saleStatus`** y **`counted`**; venta de retiro de un pedido **`pickupOrder.inherited_id`**. El listado tampoco muestra ediciones abandonadas (réplicas vencidas), ni con `?status=expired` | Mostrar `saleId` / `saleStatus` / `inherited_id ?? id` en vez del id suelto; `counted` para "cuenta en el saldo" | [19](19-payment-step-and-sale-edits.md) §6.8, [18](18-gift-cards.md) §3, [06](06-inventory-and-warehouse.md), [13](13-prepaid-branch-requests.md) |
| 3 | **Excel de unidades vendidas por producto** (`GET /variants/export/total-sales/exel`): cuenta **las mismas ventas que el Excel de ventas** (`sent`, `paid`, `cancelled_for_edit`). Antes sumaba también las **canceladas** y las **`pending` sin cobrar**, y una edición sin cobrar contaba sus prendas **dos veces** (la original y la réplica). Con `?status=` se puede pedir otro estado a propósito | Nada (lo arma el backend); avisar a quien lee el reporte: los números de días con cancelaciones bajan | [06](06-inventory-and-warehouse.md) §Dashboards |

### Checklist del front

- [ ] En el listado, una venta con `pendingEdit` muestra "Edición sin cobrar
      (Bs `amountDue`)" con "Cobrar edición" (`pendingEdit.id`) y "Cancelar
      edición".
- [ ] Montos por medio de una venta editada: tomarlos del listado/detalle
      (toda la venta), no de la respuesta del `PATCH`/pago.
- [ ] Número de venta: `inherited_id ?? id` en órdenes y en
      `pickupOrder`; `saleId` en el kardex y en los consumos de una gift card
      (con `saleStatus` y `counted`).

## 1 de diciembre — gift cards, pagos mixtos y edición que cobra la diferencia

Tres cambios del POS que salen juntos en el próximo despliegue:

1. **Gift cards** — se venden en tienda y en la web, se usan en tienda como
   parte del pago. Doc completo: [18-gift-cards.md](18-gift-cards.md).
2. **Pagos mixtos** — la forma de pago de una venta en tienda se elige
   **después** de crearla (`PUT /orders/:id/payment`) y puede combinar
   efectivo + datáfono + QR + gift card. Doc:
   [19-payment-step-and-sale-edits.md](19-payment-step-and-sale-edits.md)
   §1–§5.
3. **Editar una venta cobra la diferencia** — la venta corregida no puede
   valer menos, la diferencia se cobra con el paso de pago, y una edición sin
   cobrar se puede deshacer. Doc: [19](19-payment-step-and-sale-edits.md) §6.

Las gift cards nacen **apagadas** (`giftCardsEnabled: false`): hasta que un
ADMIN/SUPERVISOR las encienda en `/settings`, vender da `409`. Los pagos
mixtos y el modelo nuevo de edición funcionan desde el despliegue.

### Qué cambió

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | **Orden: campos nuevos** `paymentMethods` (con qué se pagó, p. ej. `["cash","qr","giftCard"]`), `cashPaid`/`cardPaid`/`qrPaid`, `giftCardApplied`, `editCredit`, `editedAt`, `voidedQrIds` | Mostrar el medio con `paymentMethods`, no con `payment_type` | [19](19-payment-step-and-sale-edits.md) §1 |
| 2 | ⚠️ **`payment_type` puede ser `null`** (venta en tienda sin forma de pago elegida) **o `"mixed"`** (más de un medio de dinero). Ningún body acepta `mixed` | Toda pantalla que traduzca `payment_type` a texto o ícono tiene que aguantar `null` y `mixed` | [19](19-payment-step-and-sale-edits.md) §1 |
| 3 | `POST /orders/in-store`: **`payment_type` opcional**. Sin él, la venta nace `pending` sin forma de pago. Con él, igual que antes (todo con ese medio) | El POS viejo sigue funcionando. Para pagos mixtos, crear sin `payment_type` | [19](19-payment-step-and-sale-edits.md) §2.1 |
| 4 | **Nuevo `PUT /orders/:id/payment`** (M, C): reparto del pago (`payments: [{method, amount}]` + `giftCard?`), repetible mientras la venta esté `pending`; responde `nextStep: "confirm" \| "qr"`. Pasa la venta a la caja de quien registra el pago | Pantalla "Cobrar" con efectivo / datáfono / QR / gift card y "Restante" | [19](19-payment-step-and-sale-edits.md) §2.2, §5 |
| 5 | ⚠️ `POST /orders/confirm/:id`: tres casos que antes eran `404` ahora son **`409`** con mensaje (sin forma de pago, con parte QR, tarjeta online) | Mostrar el mensaje; con "sin forma de pago" ir al paso de pago | [19](19-payment-step-and-sale-edits.md) §3 |
| 6 | **QR de una venta = solo la parte QR** (`qrPaid`), no el total. `generate-qr` ya no mira `payment_type`. Cambiar la parte QR anula en el banco los QR anteriores (`voidedQrIds`) | Si el reparto cambia, generar un QR nuevo; un `409` "ya se pagó" = no tocar nada | [19](19-payment-step-and-sale-edits.md) §4 |
| 7 | ⚠️ **Editar**: `PATCH /orders/:id` acepta la venta `sent`/`paid` directo (**`cancel-for-edit` ya no hace falta**). La venta corregida **no puede valer menos** (`400`). Responde la réplica + `amountDue` + **`nextStep: "done" \| "payment"`**: con `payment` la réplica queda `pending` y hay que cobrarla | Sacar el paso `cancel-for-edit`; después del `PATCH`, con `payment` abrir el cobro **con el id de la réplica** | [19](19-payment-step-and-sale-edits.md) §6.2, §6.7 |
| 8 | `POST /orders/:id/edit-reprice` acepta `sent`/`paid`/`cancelled_for_edit` (antes solo `cancelled_for_edit`, ver [17](17-changelog-2026-11.md) 10/11) y trae `orderTotal`, `editCredit`, `minimumTotal`, `belowMinimum`, `amountDue`, `differenceBlocked`, `shipmentPrice` | "A cobrar" y deshabilitar "Guardar" con `belowMinimum` | [19](19-payment-step-and-sale-edits.md) §6.1 |
| 9 | **Nuevo `POST /orders/:id/cancel-edit`** (M, C): deshace una edición sin cobrar. `cancel/:id` sobre la réplica pendiente hace lo mismo | Botón "Cancelar edición" en edición y en el cobro de la diferencia | [19](19-payment-step-and-sale-edits.md) §6.4 |
| 10 | **Edición abandonada vuelve sola**: si la réplica vence o se cancela, la venta original vuelve a `sent` (en la próxima lectura) | Nada; no extrañarse si una venta en edición reaparece `sent` | [19](19-payment-step-and-sale-edits.md) §6.5 |
| 11 | Ventas **web**: edición sin diferencia igual que en tienda; **con diferencia → `409`** (todavía no se cobra) | Usar `differenceBlocked` para avisar antes | [19](19-payment-step-and-sale-edits.md) §6.6 |
| 12 | ⚠️ `GET /orders?paymentType=X` = toda venta que **usó** X (sola o combinada); `mixed` = las que combinaron. Antes era el único `payment_type` | Revisar filtros y textos ("Ventas en efectivo" incluye mixtas con efectivo) | [19](19-payment-step-and-sale-edits.md) §7 |
| 13 | **Excel de ventas**: no lista `pending`; "Tipo Pago" = medios unidos; totales por **día de cobro** (cuadran con las cajas); filas nuevas "TOTAL GIFT CARD", "TOTAL ANTICIPOS DE PEDIDOS" e "INCLUYE: COBRADO POR EDICIONES DE VENTAS DE OTROS DÍAS" | Nada (lo arma el backend); avisar a quien lee el reporte | [19](19-payment-step-and-sale-edits.md) §7 |
| 14 | **Caja**: `summary` trae `giftCardSales` y `giftCardRefunds`; el cierre guarda `giftCardSalesAmount`/`giftCardRefundsAmount`; una venta mixta reparte su plata en cada medio. Nuevo `409` al cerrar con un **QR de gift card** vivo. Excel de cajas con columnas "Gift cards vendidas/devueltas" | Mostrar las dos líneas de gift cards en el cierre y en "Mis cajas" | [07](07-branches-daily-cash-billing.md) §Caja |
| 15 | **Gift cards**: `/gift-cards` (vender, buscar por código, listar, detalle, descartar, anular, facturar), QR `generate-qr/gift-card/:id`, configuración en `/settings` | Pantallas nuevas de POS y admin | [18](18-gift-cards.md) §1–§6, §8 |
| 16 | **Gift cards web**: `/web-page/gift-cards` (config pública, comprar, mis gift cards, descartar), QR `generate-qr/web-gift-card/:id`, tarjeta `card/gift-card/checkout-params` y página de retorno **nueva** `/w/gift-cards/confirmed` | Página de compra, "Mis gift cards" en la cuenta y página de retorno | [18](18-gift-cards.md) §7, [08](08-customer-account.md) |
| 17 | **Factura**: `montoGiftCard` lo calcula el backend; `codigoMetodoPago` = código SIAT de la combinación (1, 2, 7, 27, 10, 13, 35, 86…); la factura de una venta editada cubre la venta entera; la factura de emisión de una gift card no se anula desde el panel SIAT (`400`), se anula anulando la gift card | Nada que mandar; mostrar el `400` en el panel SIAT | [07](07-branches-daily-cash-billing.md) §Facturación |

### Qué se rompe

- ⚠️ **`payment_type` `null` y `mixed`** (#2): un `switch` sin esos casos
  muestra vacío o rompe.
- ⚠️ **Editar** (#7): un front que deja el total más bajo recibe `400`; uno que
  no mira `nextStep` deja la réplica `pending` sin cobrar (vuelve sola al
  vencer, pero la edición no se aplica). `cancel-for-edit` + `PATCH` sigue
  funcionando, pero el `PATCH` ya no confirma una venta más cara.
- ⚠️ **`confirm/:id` con `409`** en vez de `404` (#5).
- ⚠️ **Filtro `paymentType`** devuelve otras ventas que antes (#12).
- Lo demás son campos y endpoints nuevos.

Al desplegar, el backend completa solo las columnas nuevas de las ventas
viejas (cajas y totales de antes no cambian).

### Checklist del front

**POS — cobro**
- [ ] Mostrar el medio de pago con `paymentMethods` (listado, detalle, ticket).
- [ ] Soportar `payment_type: null` y `"mixed"` en todos lados.
- [ ] Crear la venta sin `payment_type` y abrir la pantalla "Cobrar".
- [ ] Pantalla "Cobrar": efectivo, datáfono, QR, gift card (con `lookup` para
      ver `available`), "Restante" en vivo, `PUT /orders/:id/payment`.
- [ ] Según `nextStep`: `confirm` → `POST /orders/confirm/:id`; `qr` →
      cobrar lo demás, generar el QR por `qrPaid` y pollear `verify`.
- [ ] Mostrar los `409` de `confirm/:id` y del paso de pago.

**POS — edición**
- [ ] Quitar la llamada a `cancel-for-edit` antes de editar.
- [ ] Vista previa con `edit-reprice`: "A cobrar" (`amountDue`),
      `belowMinimum` deshabilita "Guardar".
- [ ] Después del `PATCH`: `done` → listo; `payment` → cobrar **la réplica**.
- [ ] Botón "Cancelar edición" (`POST /orders/:id/cancel-edit`).
- [ ] Web: avisar con `differenceBlocked`.

**Gift cards (POS y admin)**
- [ ] Configuración en `/settings` (interruptor de venta, vigencia, mínimo,
      códigos SIAT).
- [ ] Vender (efectivo/datáfono/QR), polling del QR, "Descartar"
      (`canCancel`).
- [ ] Buscar por código, listado con filtros, detalle con consumos.
- [ ] Anular (pide el **código** y el motivo; botón con `canVoid`).
- [ ] Reintentar la factura de emisión si quedó sin factura.

**Gift cards (web)**
- [ ] Compra con `GET /web-page/gift-cards/config` (ocultar con
      `enabled: false`).
- [ ] Pago por QR y con tarjeta; página `/w/gift-cards/confirmed`.
- [ ] "Mis gift cards" en la cuenta, con "Descartar" las sin pagar.

**Caja y reportes**
- [ ] Líneas "Gift cards vendidas" / "Gift cards devueltas" en el cierre, en
      `current` y en "Mis cajas" (`null` en cajas viejas = 0).
- [ ] Mensaje del `409` de cierre por QR de gift card.
- [ ] Revisar textos del filtro `paymentType` del listado de ventas.
- [ ] Avisar a quien lee los reportes: en el Excel de **ventas**, "TOTAL GIFT
      CARD" = lo que los clientes **pagaron con** gift card (no entró plata ese
      día); en el de **cajas**, "Gift cards vendidas" = la plata por **vender**
      gift cards (no es venta de ropa, no está en el Excel de ventas).

### Pendientes de confirmar

- La ruta de retorno de Cybersource para gift cards
  (`{FRONTEND_URL}/w/gift-cards/confirmed`) la propuso el backend: si el
  front prefiere otra, avisar antes del despliegue.
