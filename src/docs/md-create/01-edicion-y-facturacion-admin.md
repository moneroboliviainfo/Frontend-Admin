# Edición y facturación de una venta — qué hace el admin

> Para el equipo de backend. Es el **lado del panel de administración**: qué
> endpoints estamos llamando, desde qué pantalla, en qué orden y con qué
> condiciones mostramos u ocultamos cada botón.
>
> Front: `Monero-Admin`, rama `develop`. Integrado contra los docs
> `18-gift-cards`, `19-payment-step-and-sale-edits` y el changelog
> `20-changelog-2026-12` (hasta el 4/12/2026).
>
> **v2 — 4/12/2026.** Corregido con la respuesta del backend a la v1: los seis
> puntos que nos marcaron ya están aplicados (dos eran errores de este
> documento, cuatro eran del código). Lo que cambió está marcado con ✱.

---

## 1. Las dos pantallas que intervienen

| Pantalla | Dónde | Qué hace |
|---|---|---|
| **Detalle de la venta** | `Ventas > Listar Ventas` → clic en una fila | Ver, corregir (manda al POS), cancelar, facturar, anular, revertir |
| **POS** | `Ventas > Venta en Tienda` (`/sales/instore`) | Arma el carrito, guarda la corrección y cobra la diferencia |

El detalle **no edita**: manda al POS por URL.

- Corregir: `/sales/instore?editOrderId=<id de la versión vigente>`
- Cobrar una corrección ya guardada: `/sales/instore?cobrarEdicion=<pendingEdit.id>`

---

## 2. Endpoints que usamos

### Leer

| Endpoint | Desde dónde | Para qué |
|---|---|---|
| `GET /api/orders` | Listado de ventas | La tabla. Filtros: `status`, `type`, `paymentType`, `branchId`, `orderId`, fechas |
| `GET /api/orders/:id` | Detalle (al abrirlo y después de cada acción) | La fuente de verdad del detalle. Se usa el **`id` de la fila del listado**, nunca `inherited_id` |
| `GET /api/settings` | Configuración y POS | `saleEditDays`, y la configuración de gift cards |

### Corregir una venta

| Endpoint | Cuándo lo llamamos |
|---|---|
| `POST /api/orders/:id/edit-reprice` | En vivo, cada vez que cambia el carrito mientras se corrige |
| `PATCH /api/orders/:id` | Al apretar "Guardar cambios" (body: `{ items }`) |
| `POST /api/orders/:id/cancel-edit` | Botón "Deshacer la corrección" (con el id de la **réplica**) |

**`POST /api/orders/cancel-for-edit/:id` ya no se llama.** El método sigue en
el servicio pero no lo usa ninguna pantalla.

### Cobrar

| Endpoint | Cuándo |
|---|---|
| `PUT /api/orders/:id/payment` | Siempre que haya que registrar el reparto: cobro combinado, cobro con gift card y cobro de la diferencia de una corrección |
| `POST /api/orders/confirm/:id` | Cuando el paso de pago responde `nextStep: "confirm"` |
| `POST /api/payments/generate-qr` | Cuando responde `nextStep: "qr"` (o el medio elegido es QR) |
| `GET /api/payments/verify/:orderId` | ✱ Polling mientras se espera al banco. El parámetro es el **id de la orden que se cobra** — al cobrar una diferencia, el de la réplica (`pendingEdit.id`) |

### Facturar

| Endpoint | Cuándo |
|---|---|
| `POST /api/orders/:id/facturar` | Botón "Emitir Factura" |
| `POST /api/orders/:id/facturar-contingencia` | Botón "Facturar por Contingencia" (pide CAFC, evento significativo y fecha) |
| `POST /api/facturacion/facturacion/anulacion` | Botón "Anular Factura" (body: `{ facturaId, codigoMotivo }`) ✱ |
| `POST /api/facturacion/facturacion/reversion` | Botón "Revertir anulación" (body: `{ facturaId }`) ✱ |

Siempre con el **`id` de la versión vigente** de la venta, el que vino en el
listado — nunca con `inherited_id`.

---

## 3. El número de venta

En **toda** la interfaz mostramos `inherited_id ?? id`. El `id` solo se usa
para llamar endpoints. Los campos que consumimos para esto:

| Lugar | Campo que usamos |
|---|---|
| Listado y detalle de ventas | `inherited_id ?? id` |
| Kardex (movimientos de stock) | `saleId` (caemos a `orderId` si no viene) |
| Consumos de una gift card | `order.saleId`, `order.saleStatus` y `counted` |
| Retiro de un pedido entre sucursales | `pickupOrder.inherited_id ?? pickupOrderId` |

Los mensajes de error del backend los mostramos **tal cual**, sin
reescribirlos: ya vienen con el número de venta.

---

## 4. Cuándo mostramos cada botón en el detalle

Esto es lo que el front decide **antes** de llamar. No duplicamos reglas del
backend salvo las que están acá; si alguna se nos escapa, el 400/409 se
muestra tal cual.

### "Editar venta" / "Seguir editando" ✱

Se muestra si **todas** se cumplen:

1. El rol puede operar la venta (MANAGER / CASHIER; a ADMIN y SUPERVISOR se
   les oculta porque el back responde 403).
2. **No hay `pendingEdit`.** Con una corrección sin cobrar no ofrecemos
   editar: ahí van "Cobrar la diferencia" y "Deshacer la corrección".
3. No es una venta **web con envío FedEx** (`type: 'online'` sin `shipment`),
   tenga guía emitida o no.
4. El estado es `paid`, `sent` o `cancelled_for_edit`.
5. `now < editableUntil` (o `editableUntil` no viene) — **solo para `paid` y
   `sent`**. Con `cancelled_for_edit` sin `pendingEdit` mostramos "Seguir
   editando" sin mirar el plazo: es la única forma de cerrar las ventas que
   quedaron trabadas con el modelo anterior.

### "Cancelar Orden"

1. El rol puede operar la venta.
2. `now < editableUntil`, **solo si la venta está `paid` o `sent`**. Una venta
   `pending` se cancela siempre.
3. **No hay `pendingEdit`.** Si lo hay, no ofrecemos cancelar: el panel de la
   corrección dice que primero hay que deshacerla (así evitamos el 409).
4. La factura no está viva ✱ — "viva" = cualquier estado salvo `ANULADA` y
   `RECHAZADA`, así que incluye las de contingencia que esperan el paquete
   (`PENDIENTE` / `ENVIADA` / `OBSERVADA`). Sabemos que esta regla es nuestra
   y que el backend deja cancelar una venta facturada: la mantenemos porque
   cancelar sin anular la factura deja la contabilidad mal.

Cuando el plazo venció mostramos un aviso explícito en el detalle — si no, el
cajero no entiende por qué desaparecieron los dos botones.

### "Facturar" / "Emitir Nueva Factura" ✱

Se muestra si:

1. El estado es facturable: en una venta **de tienda**, `sent`; en una venta
   **web**, `paid` o `sent` **con cualquier medio de pago** (antes exigíamos
   `card_online`, y eso dejaba sin poder facturar una venta web pagada por QR
   a la que le falló la factura automática).
2. No hay factura, **o** la que hay está `ANULADA` o `RECHAZADA`.
3. Hay datos de facturación (`billing`).

O sea: **no ofrecemos facturar** una venta `pending`, una `cancelled_for_edit`
(incluida la que tiene `pendingEdit`), una `completed_edition`, una cancelada
ni una que ya tiene una factura viva.

### "Anular Factura"

Solo con la factura en `VALIDADA`.

### "Revertir anulación" ✱

Solo con la factura en `ANULADA`, **también en una venta corregida** (desde el
4/12 la factura anulada sigue colgada de la venta, así que hay desde dónde
revertirla). Si otra versión de la venta ya tiene factura válida, mostramos el
`400` del backend.

---

## 5. Los casos de la corrección, uno por uno

### Caso A — Corrección que no cambia el total o lo sube, venta de tienda

1. Detalle → "Editar venta" → POS con `?editOrderId=`.
2. Mientras se arma el carrito, `POST /orders/:id/edit-reprice` en cada
   cambio. De la respuesta usamos:
   - `amountDue` → "Al guardar hay que cobrar Bs X de diferencia".
   - `belowMinimum` → alerta y **"Guardar" deshabilitado**.
   - `minimumTotal` → el monto que nombramos en esa alerta.
   - `differenceBlocked` → ver el caso C.
   - El 400 de `Insufficient stock` lo parseamos para marcar las prendas sin
     stock y bloquear el "+" de esas.
3. "Guardar cambios" → `PATCH /orders/:id`.
   - `nextStep: "done"` → listo, pantalla de éxito.
   - `nextStep: "payment"` → abrimos el cobro **con el id de la réplica** que
     vino en la respuesta, por el monto `amountDue`.

### Caso B — La diferencia quedó sin cobrar

La venta vuelve al listado como una sola fila, en `cancelled_for_edit`, con
`pendingEdit`. Mostramos:

- En el listado: chip `Corrección sin cobrar · Bs <amountDue>`.
- En el detalle: un panel con `pendingEdit.totalPrice`, `pendingEdit.amountDue`
  y `pendingEdit.expiresAt`, y dos botones:
  - **Cobrar la diferencia** → POS con `?cobrarEdicion=<pendingEdit.id>`, que
    hace `GET /orders/:id` de la réplica, toma su **`amountDue`** ✱ y entra
    directo al cobro (`PUT /orders/:id/payment` → `confirm` o `generate-qr`).
  - **Deshacer la corrección** → `POST /orders/:id/cancel-edit` con
    `pendingEdit.id`.
- Mientras exista `pendingEdit`: no se puede cancelar la venta ni facturar.

Si la réplica vence sola, esperamos que la venta reaparezca `sent` en la
próxima lectura. No hacemos nada para eso.

### Caso C — Venta **web** que quedaría más cara

Con `differenceBlocked: true` en la vista previa mostramos una alerta roja
("Esta venta es de la web y quedaría más cara: todavía no se le puede cobrar
la diferencia al cliente") y **deshabilitamos "Guardar"**, para no mandar un
`PATCH` que va a dar 409.

### Caso D — Plazo vencido

Con `now >= editableUntil` no mostramos ni "Editar" ni "Cancelar". Si igual
llegara un 409 (por ejemplo, la pantalla quedó abierta y el plazo venció en el
medio), lo mostramos tal cual.

`saleEditDays` se edita desde `Configuración` con `PATCH /settings`, y ahí
avisamos que el cambio afecta también a las ventas ya hechas.

---

## 6. Los casos de la factura, uno por uno

### Caso 1 — Venta sin corregir

Flujo de siempre: "Facturar" → `POST /orders/:id/facturar`. Si falla,
"Facturar por Contingencia" con CAFC + evento significativo + fecha.

### Caso 2 — Venta corregida, factura de antes (`facturaDesactualizada: true`)

Mostramos la factura vieja con un cartel: **"La factura es de antes de la
corrección"**, aclarando que sigue siendo válida y que solo se cambia si el
cliente la pide. En el listado, la columna de factura dice "De antes de la
corrección".

Si el cliente la pide, el botón **"Anular y volver a facturar"** hace el
trámite en **dos pasos separados**:

1. `POST /facturacion/facturacion/anulacion` con `factura.id`.
2. Con la factura ya `ANULADA`, aparece "Emitir Nueva Factura" →
   `POST /orders/:id/facturar` con el id de la **versión vigente**.

Los hacemos separados a propósito: si encadenáramos las dos llamadas y fallara
la segunda, la venta quedaría sin factura y sin nadie mirando. Entre un paso y
el otro siempre se puede revertir la anulación.

### Caso 3 — Plazo del SIN para anular ✱

Usamos **`facturaAnulableHasta`** (le restamos 1 ms para mostrar el último
día). Ya sacamos el cálculo del día 9 que teníamos en el front.

- Dentro del plazo: mostramos la fecha límite junto al botón.
- Fuera del plazo: **no mostramos el botón** y explicamos que el cambio hay
  que tramitarlo ante el SIN.
- `null`: no mostramos plazo ninguno.

### Caso 5 — La factura vieja ya está anulada ✱

Con `facturaDesactualizada: true` y la factura en `ANULADA`, el cartel cambia
de texto: dice que ya está anulada, que ahora corresponde **emitir la de la
venta corregida** y que, si al final no hacía falta cambiarla, se puede
**revertir la anulación** mientras la venta no tenga otra factura.

### Caso 4 — Facturas anteriores

Cuando viene `facturasAnteriores` mostramos la lista aparte, para que quede el
rastro de lo que se anuló.

---

## 7. Qué asumimos del backend

Esto es lo que damos por cierto. Si alguna no se cumple, avisen:

1. `GET /orders` y `GET /orders/:id` traen `editableUntil`, `pendingEdit`,
   `facturaDesactualizada`, `amountDue`, `facturaAnulableHasta`,
   `paymentMethods`, `cashPaid` / `cardPaid` / `qrPaid` / `giftCardApplied` e
   `inherited_id`.
2. En el **listado y el detalle** esos montos por medio son los de **toda la
   venta**; en las respuestas de las acciones (`PATCH`, `PUT …/payment`,
   `confirm`) son los de esa orden. Lo tratamos así: el desglose por medio que
   mostramos en el detalle sale del `GET`, no de la respuesta de una acción.
3. `pendingEdit.id` sirve directo para `PUT /orders/:id/payment`,
   `POST /orders/:id/cancel-edit` y `POST /payments/generate-qr`.
4. ✱ La diferencia de una corrección la tomamos de **`amountDue`** del `GET`.
   Ya no calculamos `totalPrice − editCredit` (que se olvidaba del anticipo de
   un pedido). Solo caemos a `totalPrice` si `amountDue` no viniera.
5. `counted` viene en los consumos de una gift card; sin el campo caemos a
   `!voidedAt`.
6. El kardex trae `saleId` en los movimientos de tipo `venta`.

---

## 8. Lo que todavía NO hace el admin

- No mostramos nada especial para `?status=expired`: confiamos en que el
  listado ya no trae las correcciones abandonadas.
- Las gift cards de la **web** (compra, "Mis gift cards", la página de retorno
  `/w/gift-cards/confirmed`) no son de este panel: van en el sitio público.
