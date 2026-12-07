# Cambios en `develop` — noviembre de 2026

## 27 de noviembre (2) — pantalla de traslados más simple + contador `awaitingPayment`

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | `GET /branch-transfers/pending-count` trae **`awaitingPayment`**: pedidos por QR sin pagar (`pending_payment`, QR vivo o vencido) de la tienda que pidió. Un QR vencido no se anula solo; la tienda tiene que generar otro o anular | Chip "Esperando pago" (`status=pending_payment`) con este contador; sumarlo al badge de la tienda | [15](15-replenishments-and-transfer-stages.md) §3 |
| 2 | **Recomendación de pantalla** (sin cambio de API): la fila de 11 chips se reemplaza por chips **"Por hacer"** según el rol (tienda: Esperando pago, Por despachar, Por recibir, Esperando al cliente, Devolver dinero; central: Avisos por atender, Devoluciones por recibir, Por revisar), un desplegable **"Tipo"** (Pedido de cliente, Pedido para la tienda, Reposición, Devolución) y **"Más filtros"** plegado (estado, dirección, fechas). La columna de estado muestra `stageLabel` | Rehacer la barra de filtros de Traslados | [15](15-replenishments-and-transfer-stages.md) §6 |

**Qué se rompe:** nada (campo nuevo en la respuesta).

- [ ] Chips "Por hacer" por rol, con los contadores de `pending-count` (tabla de 15 §6).
- [ ] Desplegable "Tipo" con 4 opciones; quitar los chips "Envíos de la central" y "Reposiciones" (ahora son lo mismo).
- [ ] Estado, Dirección y fechas dentro de "Más filtros".
- [ ] Columna de estado con `stageLabel`.

## 27 de noviembre — "envío de la central" pasa a llamarse "reposición"

Un solo nombre para cada cosa:
- **Reposición** = todo lo que la bodega principal le manda a una tienda, por
  su cuenta (directa) o porque la tienda se lo avisó. Antes se llamaba
  "envío" (`central_dispatch`).
- **Aviso de reposición** = lo que la tienda le pide a la central (variantes
  sin cantidad). Antes se llamaba "reposición". Mientras espera es una
  reposición con `fromRequest: true` en `pending_dispatch`; al atenderlo, sale
  como reposición.

**El modelo no cambia** (mismos estados, reglas y pantallas): cambian
nombres de la API, rutas y textos. Detalle en
[11](11-central-warehouse-and-branch-transfers.md) §0 y §2 y
[15](15-replenishments-and-transfer-stages.md) (ya actualizados).

### Viejo → nuevo

| Qué | Antes | Ahora |
|---|---|---|
| `type` | `"central_dispatch"` | **`"replenishment"`** |
| Campo "lo pidió la tienda" | `replenishment: true/false` | **`fromRequest: true/false`** |
| Filtro | `?replenishment=true\|false` | **`?fromRequest=true\|false`** (`?type=replenishment` = todas las reposiciones) |
| Crear reposición (A/S) | `POST /branch-transfers/central-dispatch` | **`POST /branch-transfers/replenishments`** |
| Plantilla Excel (A/S) | `GET /branch-transfers/central-dispatch/import/template` | **`GET /branch-transfers/replenishments/import/template`** (archivo `plantilla-reposicion-stock.xlsx`) |
| Importar Excel (A/S) | `POST /branch-transfers/central-dispatch/import` | **`POST /branch-transfers/replenishments/import`** |
| Avisar (M/C) | `POST /branch-transfers/replenishments` | **`POST /branch-transfers/replenishment-requests`** |
| Quitar variante del aviso (M/C) | `DELETE /branch-transfers/replenishments/:id/items/:itemId` | **`DELETE /branch-transfers/replenishment-requests/:id/items/:itemId`** |
| Atender / rechazar el aviso (A/S) | `POST /branch-transfers/replenishments/:id/dispatch` | **`POST /branch-transfers/replenishment-requests/:id/attend`** (mismo body) |
| Marca en variantes | `pendingReplenishment` | **`pendingReplenishmentRequest`** |
| `pending-count` | `replenishmentsPending` | **`replenishmentRequestsPending`** |
| Kardex `type` | `envio_bodega` / `envio_anulado` | **`reposicion_bodega`** / **`reposicion_anulada`** |
| Kardex / Excel (etiqueta) | "Envío desde bodega" / "Envío anulado" | "Reposición desde bodega" / "Reposición anulada" |
| `stageLabel` | "Esperando a la central" / "Por atender" / "Rechazada" | "Aviso enviado" / "Aviso por atender" / "Aviso rechazado" (los códigos `stage` y `allowedActions` **no cambian**) |
| Mensajes | "Reposición #N no encontrada", "… de la reposición", "Envío importado desde Excel" | "Aviso de reposición #N no encontrado", "… del aviso", "Reposición importada desde Excel" |

Los traslados que ya existen se convierten solos al desplegar
(`central_dispatch` → `replenishment`); el campo `fromRequest` conserva su
valor.

**Qué se rompe (todo):**
- ⚠️ **`POST /branch-transfers/replenishments` cambia de significado**: antes
  era el aviso de la tienda, ahora es crear una reposición de la central. Un
  front viejo que avise con esa ruta recibe `403` (es solo A/S). **Desplegar
  el front y el backend juntos.**
- Las rutas viejas `central-dispatch…` y `replenishments/:id/dispatch` dan `404`.
- Filtros y lógica por `type === "central_dispatch"` o por el campo
  `replenishment` dejan de coincidir; `?replenishment=` da `400` (campo no
  permitido).
- `pendingReplenishment`, `replenishmentsPending` y los códigos de kardex
  `envio_*` ya no vienen.

- [ ] Reemplazar `central_dispatch` por `replenishment` (filtros, etiquetas, condiciones).
- [ ] Reemplazar el campo y el filtro `replenishment` por `fromRequest`.
- [ ] Actualizar las 6 rutas de la tabla.
- [ ] `pendingReplenishmentRequest`, `replenishmentRequestsPending`, kardex `reposicion_*`.
- [ ] Textos de pantalla: "Envío de la central" → "Reposición"; "Pedir reposición" → "Avisar a la central".

## 26 de noviembre — Excel de stock: arreglado y con depósito + piso

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | `GET /variants/export/exel` y `GET /variants/export/stock-critico` daban **`500`** (error de SQL) para cualquier rol y sucursal. Arreglado (hotfix `bcbfd3f`) | Ninguno | — |
| 2 | `GET /variants/export/exel` es ahora el **inventario general**: ignora `branchId` y suma **depósito + piso de todas las tiendas, sin la bodega principal** (antes: una sucursal, solo lo vendible en piso). Se restan las ventas en curso; lo que está en camino (entre tiendas o desde la bodega) no cuenta hasta que se recibe. El título dice "Sucursal: Todas las tiendas (sin la bodega principal)". Un MANAGER también ve el total de la empresa | Quitar el selector de sucursal de este botón (si se manda `branchId`, se ignora) | [06](06-inventory-and-warehouse.md) |

**Qué se rompe:** nada (un `branchId` enviado se ignora).

## 24 de noviembre (2) — dos clases de pedido: para un cliente o para la tienda

Un pedido entre sucursales es **para un cliente** (siempre se cobra al
pedir, con sus datos) o un **pedido para la tienda** (sin cobro y sin
cliente). Desaparece el "pedido para un cliente sin cobro" y, con él, los
"días de apartado". **Reemplaza** a la entrada de más abajo ("pedidos sin
cliente no apartan la prenda"). Detalle en
[11](11-central-warehouse-and-branch-transfers.md) §5.3–5.6,
[13](13-prepaid-branch-requests.md) §2 y §7 y
[15](15-replenishments-and-transfer-stages.md) §4.4 y §6 (ya actualizados).

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | `POST /branch-transfers/requests` **sin `paymentType`** (reposición): mandar `customerName`, `customerPhone` o `customerCi` (con texto o `""`) → **`400`** `… los datos del cliente solo van en un pedido para un cliente (con paymentType)…`. Con `paymentType` no cambia nada (los tres obligatorios) | Formulario "Nuevo pedido": selector **"¿Es para un cliente?"**. No → sin cobro y **sin enviar** los campos del cliente. Sí → cotizar, cobro y datos del cliente | [11](11-central-warehouse-and-branch-transfers.md) §5.3 |
| 2 | Un **pedido para la tienda** recibido no espera a nadie: `pickupDeadline` y `holdUntil` en `null`, la prenda libre para la venta, etapa **`received` · Recibido** (antes "Esperando al cliente" / "Plazo vencido"), sin botones. No aparece en `awaitingPickup` ni suma en `pending-count.awaitingPickup` | Nada, si se usa `stage`/`allowedActions` | [15](15-replenishments-and-transfer-stages.md) §4.4 |
| 3 | Venta del POS con `branchTransferId` de un pedido para la tienda → **`409`** `El pedido #N es un pedido para la tienda (sin cobro): no se retira…` | Mostrar el mensaje; vender sin `branchTransferId`. En el aviso "¿Es el pedido #N?" (`awaitingPickup=true&variantIds=`) ya no aparecen pedidos para la tienda | [11](11-central-warehouse-and-branch-transfers.md) §5.4 |
| 4 | `POST /branch-transfers/pickup/:id`: solo **`{ "status": "not_picked_up", "note" }`**, con **`note` obligatoria** (el cliente pierde el anticipo). `"picked_up"` y `orderId` → `400` | Quitar el "Retirado a mano" (enlazar venta); pedir el motivo en "No retirado" | [11](11-central-warehouse-and-branch-transfers.md) §5.4, [13](13-prepaid-branch-requests.md) §7 |
| 5 | La acción **`linkPickupSale`** ya no existe en `allowedActions` | Borrar su botón | [15](15-replenishments-and-transfer-stages.md) §4.1 |
| 6 | **`branchRequestHoldDays` se quitó** de `GET /settings` y `PATCH /settings` (mandarlo → `400 property branchRequestHoldDays should not exist`). Queda solo `branchRequestPickupDays` = días de reserva del pedido para un cliente | Pantalla de configuración: un solo campo, "Días de reserva del pedido" | [13](13-prepaid-branch-requests.md) §2 |
| 7 | Campo nuevo **`forCustomer`** en cada traslado (listado, detalle y respuesta de cada acción): `true` = pedido para un cliente | Etiqueta "Para un cliente" / "Para la tienda" | [15](15-replenishments-and-transfer-stages.md) §4 |
| 8 | Filtro nuevo **`forCustomer=true\|false`** en `GET /branch-transfers` (implica `type=branch_request`) | Pestañas "Para clientes" / "Para la tienda" | [11](11-central-warehouse-and-branch-transfers.md) §6 |
| 9 | `GET /branch-transfers/pickup-stats` cuenta solo pedidos para un cliente (`notPickedUp` = perdieron el anticipo) | Nada (misma forma) | [11](11-central-warehouse-and-branch-transfers.md) §5.6 |
| 10 | Al desplegar, los pedidos **sin cobro** ya recibidos que tenían datos del cliente pasan a ser pedidos para la tienda (sin plazo ni apartado). Sus datos del cliente y `pickupStatus` quedan como historia | Nada | — |
| 11 | `POST /branch-transfers/receive/:id`: un **pedido para la tienda** acepta `location` (`"sales_floor"` por defecto, como antes, o `"warehouse"`), igual que los envíos de la central; queda en `receivedLocation` y "apareció en destino" vuelve ahí. Un pedido **para un cliente** sigue entrando siempre al piso: mandar `location` → `400 Un pedido para un cliente entra siempre al piso: no se elige la ubicación` (antes el mensaje decía "Un pedido entre sucursales…") | En "Por recibir", selector de ubicación (Depósito / Piso) también en pedidos para la tienda, y **mandar siempre `location`** (no depender del valor por defecto, que cambia según el tipo) | [11](11-central-warehouse-and-branch-transfers.md) §3 |
| 12 | **Nombres**: a la clase sin cobro se la llama **"pedido para la tienda"** ("reposición" queda solo para la de la central, `replenishment`). Mensajes: `El pedido #N es un pedido para la tienda (sin cobro): no se retira…`, `… un pedido para la tienda no lleva cliente`, `El pedido #N no se cobra: es un pedido para la tienda (sin anticipo)` (antes `… es un traspaso sin anticipo`) | Usar los mismos nombres en pantalla: "Para un cliente" / "Para la tienda" | — |

**Qué se rompe:**
- La pantalla de configuración, si sigue mandando `branchRequestHoldDays` en
  el `PATCH /settings` (`400`).
- El formulario de pedido, si manda los campos del cliente vacíos (`""`) o
  con datos sin `paymentType` (`400`).
- "Retirado a mano" (`pickup` con `picked_up`) y "No retirado" sin nota
  (`400`).

- [ ] Configuración: quitar "días de apartado"; renombrar el otro a "Días de
      reserva del pedido".
- [ ] Nuevo pedido: selector "¿Es para un cliente?" (no → sin cobro ni datos
      del cliente; sí → cotizar + cobro + datos obligatorios).
- [ ] "No retirado": pedir el motivo (obligatorio) y confirmar "el cliente
      pierde Bs X".
- [ ] Quitar el botón `linkPickupSale` / "Retirado a mano".
- [ ] "Por recibir": selector de ubicación también en pedidos para la
      tienda; mandar siempre `location`.
- [ ] (Opcional) Pestañas "Para clientes" / "Para la tienda" con
      `forCustomer`; etiqueta con `forCustomer` en el listado.
- [ ] Vista única de traslados para cajeros y admin (recomendada):
      [15](15-replenishments-and-transfer-stages.md) §6. Resumen de una
      página al inicio de [11](11-central-warehouse-and-branch-transfers.md).

## 24 de noviembre — pedidos sin cliente no apartan la prenda

> **Reemplazado** por la entrada de arriba: ya no existe el pedido sin cobro
> con datos del cliente, así que "cargar un dato del cliente para que aparte"
> ya no aplica.

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Un pedido entre sucursales **sin cobro y sin datos del cliente** (`customerName`, `customerPhone` y `customerCi` en `null`) se recibe con `holdUntil: null`: la prenda entra al piso **libre para la venta** (antes quedaba apartada `branchRequestHoldDays` días y el POS no la mostraba como disponible). Los ya recibidos así se liberan al desplegar | Al crear un pedido sin cobro para un cliente, **cargar al menos un dato del cliente** si se quiere que la prenda quede apartada. Si `holdUntil` es `null`, no mostrar "apartado hasta" | [11](11-central-warehouse-and-branch-transfers.md) §5.5, [13](13-prepaid-branch-requests.md) §2 |

**Qué se rompe:** nada. El pedido sigue figurando en "pedidos recibidos"
hasta `pickupDeadline`, como antes.

- [x] ~~Formulario de pedido sin cobro: aclarar que sin datos del cliente
      la prenda no queda apartada.~~ (reemplazado por la entrada de arriba)

## 19 de noviembre — aviso de ventas en línea por despachar

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Endpoint nuevo **`GET /orders/pending-count`** (A, S, M, C): ventas online pagadas y sin enviar (`PAID`) → `toShip`, `toShipFedex`, `fedexNeedsNewTracking`, `oldestPaidAt` y `orderIds` (la de pago más antiguo primero). MANAGER/CASHIER: su sucursal; ADMIN/SUPERVISOR: `?branchId` o todas | Badge "Por despachar" consultado cada ~30 s, como el de traslados; al hacer clic, redirigir con `orderIds` | [05](05-orders-lifecycle-and-pos.md) §Aviso de ventas en línea por despachar |

**Qué se rompe:** nada.

- [ ] Badge "Por despachar" con `toShip` (polling ~30 s).
- [ ] Clic: una sola → detalle; varias → listado `type=online&status=paid`.
- [ ] Alerta aparte si `fedexNeedsNewTracking` > 0.

## 19 de noviembre — Excel de cajas y totales por medio de pago en el de ventas

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Endpoint nuevo **`GET /dailyCash/export/exel`** (A, S): Excel de cajas con filtros `branchId` (sin él = todas), `status`, `userId`, `startDate`, `endDate` (fecha de apertura). Hoja "Cajas" (una fila por caja + totales) y hoja "Gastos y retiros" | Botón "Exportar Excel" en el historial de cajas del admin, con los filtros de la pantalla + rango de fechas | [07](07-branches-daily-cash-billing.md) §Historial |
| 2 | `GET /orders/export/exel`: al final, **TOTAL EFECTIVO / QR / TARJETA (POS) / TARJETA ONLINE** antes de "TOTAL DE VENTAS" (suman exactamente el total). Una venta editada cuenta con el medio de pago de la original, y su "Tipo Pago" también muestra el de la original | Ninguno (mismo endpoint y mismo archivo) | — |
| 3 | En los Excel, la medianoche se muestra como `00:00:00` (antes salía `24:00:00`) | Ninguno | — |

**Qué se rompe:** nada.

- [ ] Botón de exportar en el historial de cajas (admin/supervisor).

## 19 de noviembre — buscador por número en el listado de traslados

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | `GET /branch-transfers?search=` busca **solo por el número del traslado**, exacto (`33` o `#33` → solo el 33). Cualquier otro texto → lista vacía. Antes también buscaba (sin documentar) por cliente y producto, y con `33` traía además los de teléfono/CI con "33" | Cuadro de búsqueda numérico en el listado de pedidos / envíos; combinable con los demás filtros | [11](11-central-warehouse-and-branch-transfers.md) §6 |

**Qué se rompe:** solo si el front ya buscaba por nombre, teléfono, CI o
producto en este listado: eso deja de traer resultados.

- [ ] Buscador por número en el listado de traslados (`search`).

## 10 de noviembre — fechas de los descuentos de temporada

Editar un descuento de temporada no validaba las fechas: se podía dejar sin
fin (`null`) y quedaba aplicando para siempre en POS y web pero **oculto** en
`GET /discounts`. Ahora se valida y hay una sola regla de "vigente". Detalle
en [09](09-admin-catalog-crud.md) §Discounts (ya actualizado).

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | `PATCH /discounts/seasonal/:id`: `startDate`/`endDate` siguen siendo opcionales (omitida = no cambia), pero si vienen tienen que ser una fecha válida; **`null` → `400`** | No mandar `null` para "sin fin": un descuento sin fin es uno permanente | [09](09-admin-catalog-crud.md) |
| 2 | `POST /discounts/seasonal` y `PATCH /discounts/seasonal/:id`: **inicio posterior al fin → `400`** (`La fecha de inicio del descuento no puede ser posterior a la de fin`). Se mira con los valores ya combinados: en un PATCH que manda solo una, contra la guardada | Validar en el formulario y mostrar el mensaje del 400 | [09](09-admin-catalog-crud.md) |
| 3 | Un descuento de temporada al que le falte una fecha **ya no aplica** en ningún lado (antes aplicaba en el precio pero no salía en los listados). Editarlo exige mandar las dos fechas | Ninguno, salvo datos viejos rotos | [09](09-admin-catalog-crud.md) |
| 4 | **`GET /discounts` (admin) también trae los programados** (activos que todavía no empezaron). Antes desaparecían hasta su fecha de inicio. Siguen sin salir los desactivados y los vencidos | Mostrarlos en la lista | [09](09-admin-catalog-crud.md) |
| 5 | Campo nuevo **`scheduled`** en `GET /discounts`, `GET /discounts/:id` y la respuesta de create/update: `true` = programado, todavía no se cobra | Etiqueta "Programado (desde …)" | [09](09-admin-catalog-crud.md) |

**Qué se rompe:** nada, si el front ya manda las dos fechas válidas. Si en
algún lado se asume que todo lo de `GET /discounts` se está cobrando hoy,
hay que mirar `scheduled`.

- [ ] Formulario de temporada: fin ≥ inicio, sin opción de dejar el fin vacío.
- [ ] Lista de descuentos: etiqueta "Programado" cuando `scheduled` es `true`.

## 10 de noviembre — editar una venta conserva el precio cobrado

Antes, la venta corregida (`PATCH /orders/:id`) se recalculaba con el
precio y el descuento **de hoy**: si el descuento había vencido o el precio
había cambiado, el total ya no cuadraba con lo cobrado ni con la caja.
Detalle en [05](05-orders-lifecycle-and-pos.md) §7 (ya actualizado).

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | La venta corregida conserva el precio y descuento originales **por producto**, hasta la cantidad original; lo de más o los productos nuevos van al precio de hoy en una línea aparte | Mostrar las líneas como vienen (puede haber dos líneas de la misma variante con distinto precio) | [05](05-orders-lifecycle-and-pos.md) §7 |
| 2 | Endpoint nuevo **`POST /orders/:id/edit-reprice`** (M, C, su sucursal, venta en `CANCELLED_FOR_EDIT` — **desde el 1/12 también `sent`/`paid`, con más campos y plazo**: ver [20](20-changelog-2026-12.md)): `{ items }` → misma respuesta que `reprice` + `keptPrices` (lo cobrado en la original, con `remaining`). Da los mismos precios que va a cobrar el `PATCH` | En modo edición, llamarlo **en vez de** `POST /orders/reprice` (que muestra los precios de hoy); aviso "precio original" con `keptPrices` | [05](05-orders-lifecycle-and-pos.md) §7 |

**Qué se rompe:** nada. Pero si en modo edición se sigue usando
`POST /orders/reprice`, la vista previa puede mostrar un total distinto del
que queda.

- [ ] Modo edición: `cancel-for-edit` **antes** de `edit-reprice` (al
      entrar en modo edición, o al guardar con un diálogo de confirmación:
      las dos opciones en [05](05-orders-lifecycle-and-pos.md) §7 "Flujo
      completo").
- [ ] Modo edición: `edit-reprice` en lugar de `reprice` en cada cambio del
      carrito; precios y total de la pantalla salen de su respuesta.
- [ ] Aviso de precio original por producto con `keptPrices` / `remaining`
      (sumar por `productId`).
- [ ] Mostrar las líneas tal cual (la misma variante puede venir en dos
      líneas con distinto precio).

## 8 de noviembre — gastos y retiros de caja

El cajero registra lo que saca del cajón que no es una venta: **gastos**
(con categoría) y **retiros** (depósito al banco, entrega al encargado). Se
restan del efectivo esperado. Detalle en
[07](07-branches-daily-cash-billing.md) §Gastos y retiros (ya actualizado).

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Endpoint nuevo **`POST /dailyCash/:id/expenses`** (M, C, caja propia): `{ type: 'expense' \| 'withdrawal', category?, amount, description }`. Con la caja abierta, o al registrar el conteo de una cerrada sola | Botón "Gasto / Retiro" en el POS y en las pantallas de cierre y de conteo | [07](07-branches-daily-cash-billing.md) |
| 2 | Endpoint nuevo **`DELETE /dailyCash/:id/expenses/:expenseId`**: anula (queda con `voidedAt`) | Anular desde la lista | [07](07-branches-daily-cash-billing.md) |
| 3 | Endpoint nuevo **`GET /dailyCash/:id/expenses`** (A, S, M, C) | Detalle de gastos en el historial | [07](07-branches-daily-cash-billing.md) |
| 4 | `summary` de `GET /dailyCash/current` trae `expenses` y `withdrawals`; **`expectedCash` y `expected` ya los descuentan** | Mostrarlos en el cierre | [07](07-branches-daily-cash-billing.md) |
| 5 | Las cajas traen `expensesAmount` y `withdrawalsAmount` (`null` en las cerradas antes de este cambio: mostrar 0); **`expectedCashAmount` = apertura + `cashAmount` − gastos − retiros** | Columnas en el historial | [07](07-branches-daily-cash-billing.md) |
| 6 | `open`, `close`, `count`, `pending-count` y `current` traen la lista `expenses` | Listar los movimientos en el cierre y el conteo | [07](07-branches-daily-cash-billing.md) |

**Qué se rompe:** nada, si el front ya usa `expectedCashAmount` / `expectedCash`
para la diferencia. Si en algún lado calcula `apertura + cashAmount` a mano,
va a dar un faltante falso cuando haya gastos: usar el campo del backend.

- [ ] Formulario de gasto/retiro (tipo, categoría solo para gasto, monto,
      descripción) en el POS, en el cierre y en el conteo pendiente.
- [ ] Lista de movimientos de la caja con "Anular".
- [ ] Cierre / conteo: mostrar gastos y retiros, y el efectivo esperado ya
      descontado.
- [ ] Historial: columnas gastos / retiros y detalle con
      `GET /dailyCash/:id/expenses`.

## 6 de noviembre — cierre de caja por medio de pago

El cierre muestra el total en **efectivo**, **tarjeta** y **QR**, y el
**efectivo que tiene que haber en el cajón**. El conteo del cajero pasa a
ser **solo el efectivo**. Detalle en
[07](07-branches-daily-cash-billing.md) §Totales por medio de pago (ya
actualizado) y [05](05-orders-lifecycle-and-pos.md) §8.

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | `GET /dailyCash/current` trae `summary`: ventas, anticipos y devoluciones por medio (`cash`/`card`/`qr`/`total`), `byMethod`, `expectedCash` y `expected`, **en vivo** | Pantalla de cierre: mostrar efectivo / tarjeta / QR y el efectivo esperado **antes** de contar | [07](07-branches-daily-cash-billing.md) |
| 2 | Las cajas cerradas traen `cashAmount`, `cardAmount`, `qrAmount` y `expectedCashAmount` (respuesta del cierre, historial, conteo pendiente) | Mostrarlos en el cierre y en el historial | [07](07-branches-daily-cash-billing.md) |
| 3 | **`closingAmount` = solo el efectivo contado**; sobrante/faltante = `closingAmount − expectedCashAmount` | Cambiar el cálculo de la diferencia (antes contra `expectedAmount`) | [07](07-branches-daily-cash-billing.md) |
| 4 | Endpoint nuevo **`GET /dailyCash/mine`** (M, C): el historial de las cajas del usuario logueado, con la misma información que el del admin (`?status=`, paginado) | Pantalla "Mis cajas" en el POS | [07](07-branches-daily-cash-billing.md) §Historial |

**Qué se rompe:** si el front calcula el sobrante o faltante contra
`expectedAmount`, en una caja con ventas por QR o tarjeta va a mostrar un
faltante falso. Hay que usar `expectedCashAmount`. Las cajas cerradas antes
de este cambio traen estos campos en `null`: ahí se sigue usando
`expectedAmount`.

- [ ] Pantalla de cierre con los tres totales y el efectivo esperado (del
      `summary` de `GET /dailyCash/current`).
- [ ] El conteo (cierre y conteo pendiente) pide solo el efectivo.
- [ ] Diferencia = `closingAmount − expectedCashAmount` (si es `null`, caja
      vieja: contra `expectedAmount`).
- [ ] Historial: columnas efectivo / tarjeta / QR.
- [ ] POS: pantalla "Mis cajas" con `GET /dailyCash/mine`.

## 6 de noviembre — descuentos por sucursal

Cada descuento elige en qué **sucursal** y **canal** aplica: tienda física
y/o web de cada sucursal ("solo tienda de A", "solo web de B", "tienda de A +
web de B"…). El detalle está en [09](09-admin-catalog-crud.md) §Descuentos
(ya actualizado), [03](03-storefront-catalog.md) y
[04](04-cart-checkout-payments.md).

**Nada se rompe**: los descuentos que existían quedaron en todas las tiendas
de sus canales, los precios no cambian con el deploy, y
`appliesOnline`/`appliesInStore` se siguen aceptando y devolviendo.

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Create/update de descuentos aceptan `inStoreBranchIds` y `onlineBranchIds`; la respuesta trae `inStoreBranches`/`onlineBranches` (`[{ id, name }]`) | Formulario de descuento: elegir tiendas físicas y webs | [09](09-admin-catalog-crud.md) §Descuentos |
| 2 | `appliesOnline`/`appliesInStore` **obsoletos**: en la respuesta = "aplica en ese canal de alguna sucursal"; en el body solo cuentan si no viene la lista | Dejar de mandarlos y de usarlos para decidir | [09](09-admin-catalog-crud.md) §Descuentos |
| 3 | El precio usa el descuento de **la sucursal de la venta** (POS: la del cajero; web: la elegida; anticipo: la tienda que pide) | Nada: reprice ya lleva `branchId` | [05](05-orders-lifecycle-and-pos.md), [13](13-prepaid-branch-requests.md) |
| 4 | Catálogo web con `?branchId=`: `web-page/products` (listado y detalle), `categories/:id`, `subcategories/:id`, `outfits/:id`, `discounts` (los tres) | **Mandar siempre la sucursal elegida**; sin ella se muestra el descuento si aplica en la web de alguna | [03](03-storefront-catalog.md) |
| 5 | `POST /cart` acepta `branchId` en el body | Mandarlo (web: la elegida; POS: la del cajero) | [04](04-cart-checkout-payments.md) |
| 6 | POS (`GET /variants…?branchId=`) y admin `GET /products` traen `discount.branches` (`[{ discountId, branchId, channel }]`); con `branchId` se oculta el descuento que no aplica en ningún canal de esa sucursal | En el POS, mostrar el descuento solo si tiene `{ branchId: <la mía>, channel: 'in_store' }` | [06](06-inventory-and-warehouse.md), [09](09-admin-catalog-crud.md) §Descuentos |

### Checklist del front

- [ ] Formulario de descuento: selector de tiendas físicas y de webs.
- [ ] Web: `?branchId=` en todo el catálogo y `branchId` en `POST /cart`.
- [ ] POS: `branchId` en `POST /cart`; mostrar el descuento por
      `discount.branches` en vez de `appliesInStore`.
- [ ] Dejar de leer y mandar `appliesOnline`/`appliesInStore`.

## 3 de noviembre — caja por usuario

Qué cambió, **qué se rompe** y **qué tiene que hacer el front**. El detalle
está en [07-branches-daily-cash-billing.md](07-branches-daily-cash-billing.md)
(ya actualizado), y en [05](05-orders-lifecycle-and-pos.md) y
[13](13-prepaid-branch-requests.md).

### Resumen

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | **Caja por usuario**: cada CASHIER/MANAGER abre y cierra la suya; varias abiertas por sucursal, una por usuario | El POS trabaja siempre con "mi caja" | [07](07-branches-daily-cash-billing.md) |
| 2 | **Sin caja abierta no se vende**: crear y confirmar una venta en tienda exigen la caja de quien lo hace | Manejar el `409` (llevar a "Abrir caja") | [05](05-orders-lifecycle-and-pos.md) §1 |
| 3 | Confirmar a mano (`POST /orders/confirm/:id`) pasa la venta a la caja de **quien confirma** | Nada, salvo el `409` si no tiene caja | [07](07-branches-daily-cash-billing.md) |
| 4 | El cierre **se rechaza** con ventas pendientes o un QR de anticipo vivo | Mostrar el mensaje del `409` | [07](07-branches-daily-cash-billing.md) |
| 5 | **Cierre automático a las 00:00** (hora Bolivia) y **conteo obligatorio** después | Pantalla "registrar conteo" al entrar al POS | [07](07-branches-daily-cash-billing.md) §Cierre automático |
| 6 | Endpoints nuevos: `POST /dailyCash/:id/count`, `GET /dailyCash/pending-count` | Usarlos en el flujo de entrada al POS | [07](07-branches-daily-cash-billing.md) |
| 7 | `GET /dailyCash` filtra por `?status=` y `?userId=` | Para ver "cajas abiertas ahora" (admin, encargado) | [07](07-branches-daily-cash-billing.md) §Historial |
| 8 | Anticipos, QR de anticipo y devoluciones usan la caja de quien opera | Mensajes de `409` nuevos | [13](13-prepaid-branch-requests.md) |
| 9 | No se puede deshabilitar ni cambiar de sucursal a un usuario con su caja abierta | Mostrar el `409` en la edición de usuarios | [07](07-branches-daily-cash-billing.md) |

### ⚠️ Lo que rompe (revisar sí o sí)

1. **`GET /dailyCash/current` ya no es "la caja de la sucursal"**: devuelve
   la caja abierta **del usuario logueado**, y solo para MANAGER/CASHIER.
   ADMIN/SUPERVISOR reciben `403`: para ver las cajas abiertas usen
   `GET /dailyCash?status=open&branchId=`.
2. **`POST /dailyCash/:id/close` solo cierra la caja propia**: la de otro
   usuario da `404`. El encargado ya no cierra cajas de los cajeros (se cierran
   solas a la medianoche).
3. **`POST /orders/in-store` y `POST /orders/confirm/:id` dan `409`** si el
   usuario no tiene su caja abierta (`No tienes una caja abierta: ábrela para
   vender` / `… para confirmar la venta`). Antes se podía vender sin caja.
4. **`POST /dailyCash/open` da `409`** también si el usuario tiene una caja
   cerrada automáticamente sin conteo. Antes de "Abrir caja", consultá
   `GET /dailyCash/pending-count` y, si hay una, pedí el conteo
   (`POST /dailyCash/:id/count`).
5. **Mensajes de caja de los anticipos**: `La caja de esta sucursal no está
   abierta: …` pasó a `No tienes una caja abierta: ábrela para cobrar el
   anticipo | generar el QR del anticipo | devolver el anticipo`.
6. **`openedBy`/`closedBy` de las cajas vienen como `{ id, name }`** (antes
   el usuario completo). `closedBy: null` = la cerró el sistema a la
   medianoche (`autoClosed: true`).

Cambios que **no** rompen pero conviene saber:
- **Editar y cancelar ventas no cambian**: cualquier cajero o encargado de
  la sucursal, en cualquier momento y sin caja abierta. Son correcciones de
  registro (no se cobra ni se devuelve plata): la corrección queda en la
  caja de la venta original; si ya cerró, su cierre no cambia.
- Las cajas traen `autoClosed`, `countedAt` y `countPending` (`true` = se
  cerró sola y su dueño todavía no la contó; su `closingAmount` es `null`).
- Las órdenes traen `dailyCashId` (la caja en la que entró la venta en
  tienda; `null` en online y en ventas viejas) y `awaitingDailyCash` (`true`
  = la plata llegó con su caja cerrada y entra en el próximo cierre de la
  sucursal).
- El reporte Excel de ventas del día (`dailyCashQuantity`) suma la apertura
  de **todas** las cajas del día de la sucursal.

### Checklist del front

- [ ] Entrada al POS: `pending-count` → (conteo) → `current` → (abrir caja).
- [ ] Pantalla "Registrar conteo" de una caja cerrada automáticamente.
- [ ] Manejar `409` al vender / confirmar sin caja → llevar a "Abrir caja".
- [ ] Cierre: mostrar el `409` con lo pendiente (ventas por cobrar, QR de
      anticipo).
- [ ] Admin/encargado: "Cajas abiertas" con `GET /dailyCash?status=open`;
      dejar de usar `GET /dailyCash/current` desde ADMIN/SUPERVISOR.
- [ ] Historial: mostrar "Cierre automático" (`autoClosed`) y "Conteo
      pendiente" (`countPending`).
- [ ] Edición de usuarios: mostrar el `409` de caja abierta.
