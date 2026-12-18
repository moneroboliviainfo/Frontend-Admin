# Docs para el frontend — índice

Estos documentos existen para que quien (o quien-IA) desarrolla el frontend
entienda los flujos del backend sin tener que leer el código NestJS. Son un
**mapa**, no la fuente de verdad — antes de integrar un endpoint, confirmá el
shape exacto de request/response en Swagger.

## Convenciones base

- **Prefijo global**: todas las rutas van bajo `/api`. Ej: `POST /api/auth/login`,
  `GET /api/orders`. En estos docs se omite el prefijo por brevedad — agregalo
  siempre.
- **Swagger vivo**: `GET /api/docs` — ahí están los DTOs y responses exactos
  generados desde el código. Usalo para confirmar campos, no adivines.
- **Auth**: header `Authorization: Bearer <token>` en todo endpoint que no sea
  explícitamente público. Ver [01-auth-and-sessions.md](01-auth-and-sessions.md).
- **Validación estricta**: `whitelist: true` + `forbidNonWhitelisted: true` — si
  mandás un campo que el DTO no declara, la request entera falla con 400. No
  mandes campos "por las dudas".
- **Paginación**: los endpoints que paginan devuelven
  `{ data: T[], meta: { total, page, lastPage, limit, offset, hasNextPage, hasPreviousPage } }`.
  Se pide con query params `?limit=10&page=1&search=texto`.
- **Errores**: excepciones HTTP estándar de Nest
  (`{ statusCode, message, error }`). Conflictos de unicidad/FK en DB se
  mapean a `409 Conflict`.

## ¿Qué cambió últimamente?

Lo último: [20-changelog-2026-12.md](20-changelog-2026-12.md) — **16 de
diciembre**:
- **La gift card se ve en el chat de WhatsApp**: la página de la tarjeta
  tiene que poner las etiquetas Open Graph con `sharePreview`, armadas en el
  servidor. Ver [18-gift-cards.md](18-gift-cards.md) §13.1.

**15 de diciembre**:
- ⚠️ **Gift cards: celular obligatorio** al vender (sin él → `400`), botón
  "Enviar por WhatsApp" y tipos **permanentes o de temporada** (el POS pide
  los tipos con `?onSale=true&channel=in_store`). Ver
  [18-gift-cards.md](18-gift-cards.md) §10.2 y §13.

**1 de diciembre**:
- **Gift cards**: venta en tienda y web, uso en tienda como parte del pago,
  anulación con devolución, factura de emisión. Ver
  [18-gift-cards.md](18-gift-cards.md).
- **Pagos mixtos**: la venta en tienda se crea sin forma de pago y se cobra
  después con `PUT /orders/:id/payment` (efectivo + datáfono + QR + gift
  card). ⚠️ `payment_type` puede venir `null` o `mixed`; usar
  `paymentMethods`.
- **Editar una venta cobra la diferencia**: sin `cancel-for-edit`, nunca vale
  menos, `nextStep` después del `PATCH`, `cancel-edit` para deshacer. Ver
  [19-payment-step-and-sale-edits.md](19-payment-step-and-sale-edits.md).

Antes, [17-changelog-2026-11.md](17-changelog-2026-11.md):
- **10 de noviembre — editar una venta conserva el precio cobrado**: la
  venta corregida mantiene el precio y descuento originales por producto;
  endpoint nuevo `POST /orders/:id/edit-reprice` para la vista previa
  (reemplaza a `reprice` en modo edición). Flujo paso a paso en
  [05](05-orders-lifecycle-and-pos.md) §7.
- **10 de noviembre — descuentos**: fechas de temporada validadas (sin
  `null`, inicio ≤ fin) y `GET /discounts` (admin) también trae los
  **programados**, con `scheduled: true`.
- **8 de noviembre — gastos y retiros de caja**: el cajero registra lo que
  saca del cajón (`POST /dailyCash/:id/expenses`) y se resta del efectivo
  esperado.
- **6 de noviembre — cierre por medio de pago** (efectivo / tarjeta / QR, el
  conteo es solo el efectivo, "Mis cajas") y **descuentos por sucursal**.
- **3 de noviembre — caja por usuario**: cada cajero/encargado opera la
  suya, sin caja no se vende, cierre automático a la medianoche con conteo
  obligatorio.

Y antes, [14-changelog-2026-10.md](14-changelog-2026-10.md): los cambios
del 9 y 10 de octubre de 2026 (pedidos entre sucursales cobrados al pedir,
cobro por QR, devoluciones, configuración de plazos, desglose del cierre de
caja), qué se rompe y el checklist del front; después, la actualización
del 18 de octubre (stock de la bodega principal separado en
`centralWarehouseStock`, storefront solo con `availableStock`) y la del
**19 de octubre** (reposiciones, `stage`/`allowedActions` en los traslados,
listado de facturas por sucursal), hasta la del **23 de octubre** (entre
otras cosas, devoluciones de las tiendas a la bodega:
[16-central-returns.md](16-central-returns.md)). Los anteriores, del 28 al 30
de septiembre (rol supervisor, bodega principal, envíos y pedidos entre
sucursales, facturas), están en [12-changelog-2026-09.md](12-changelog-2026-09.md).

## Índice

| Archivo | Contenido |
|---|---|
| [01-auth-and-sessions.md](01-auth-and-sessions.md) | Login de staff, login/registro de customer (Google, guest, subscribe), sesión única, roles a alto nivel |
| [02-roles-and-permissions.md](02-roles-and-permissions.md) | Matriz completa de roles por endpoint, `@GetBranchId()`, cómo se resuelve la sucursal |
| [03-storefront-catalog.md](03-storefront-catalog.md) | Catálogo público (`web-page/*`): productos, categorías, outfits, descuentos, sucursales, banners |
| [04-cart-checkout-payments.md](04-cart-checkout-payments.md) | Carrito → reprice → crear orden (online/in-store), pagos QR y tarjeta (QR de gift cards) |
| [05-orders-lifecycle-and-pos.md](05-orders-lifecycle-and-pos.md) | Máquina de estados de la orden, flujo completo del POS, paso de pago, confirmar/cancelar/editar |
| [06-inventory-and-warehouse.md](06-inventory-and-warehouse.md) | Modelo de stock, bodega vs tienda, traspasos, kardex, dashboards |
| [07-branches-daily-cash-billing.md](07-branches-daily-cash-billing.md) | Sucursales, caja diaria (con gift cards y pagos mixtos), datos de facturación, SIAT (nivel orden, método de pago combinado, `montoGiftCard`) |
| [08-customer-account.md](08-customer-account.md) | Cuenta del cliente en el storefront: direcciones, mis órdenes, mis gift cards |
| [09-admin-catalog-crud.md](09-admin-catalog-crud.md) | CRUD administrativo completo: categories, subcategories, sizes, colors, brands, places, outfits, products, discounts, banners, sliders, shipments, files, users, customers |
| [10-siat-low-level.md](10-siat-low-level.md) | Integración SIAT de bajo nivel (catálogos, códigos CUIS/CUFD, operaciones, paquetes, cafc, facturación directa) — panel de soporte, no lo usa el flujo de venta normal |
| [11-central-warehouse-and-branch-transfers.md](11-central-warehouse-and-branch-transfers.md) | **Empezá por su §0 (resumen en una página de todos los traslados).** Bodega principal, reposiciones de la bodega a las tiendas, pedidos entre sucursales (para un cliente / para la tienda; reserva, retiro, integración con el POS), faltantes y revisión |
| [12-changelog-2026-09.md](12-changelog-2026-09.md) | Qué cambió (28–30/09/2026), qué rompe y checklist del front |
| [13-prepaid-branch-requests.md](13-prepaid-branch-requests.md) | Pedidos entre sucursales cobrados al pedir: configuración de plazos, cotizar y cobrar (efectivo, tarjeta, QR), devoluciones, venta de retiro con anticipo, anticipo perdido, caja |
| [14-changelog-2026-10.md](14-changelog-2026-10.md) | Qué cambió en octubre de 2026 (del 9 al 31/10; el 30/10, lo pendiente del storefront; el 31/10, sucursal elegida, QR y tarjeta), qué rompe y checklist del front |
| [15-replenishments-and-transfer-stages.md](15-replenishments-and-transfer-stages.md) | Avisos de reposición (la tienda avisa a la bodega, la central lo atiende con una reposición), marca `pendingReplenishmentRequest`, y `stage`/`stageLabel`/`allowedActions` de todos los traslados; vista única recomendada (§6) |
| [16-central-returns.md](16-central-returns.md) | Devoluciones de una tienda a la bodega principal (`central_return`): crear (depósito o piso), recibir en la central, anular, kardex, `returnsToReceive` |
| [17-changelog-2026-11.md](17-changelog-2026-11.md) | Qué cambió en noviembre de 2026 (3/11: caja por usuario, cierre automático, conteo obligatorio; 6/11: cierre por medio de pago, "Mis cajas", descuentos por sucursal; 8/11: gastos y retiros de caja; 10/11: fechas y programados de descuentos, editar una venta conserva el precio + `edit-reprice`; 19/11: ventas por despachar, Excel de cajas, buscador de traslados; 24/11: pedidos para un cliente / para la tienda, sin días de apartado), qué rompe y checklist del front |
| [18-gift-cards.md](18-gift-cards.md) | Gift cards: configuración, venta en tienda (efectivo, datáfono, QR), descartar, buscar y listar, usarla para pagar, anular con devolución, factura de emisión, compra web (QR, tarjeta), "mis gift cards", caja, tipos permanentes o de temporada (§10.2), envío por WhatsApp desde la tienda (§13) |
| [19-payment-step-and-sale-edits.md](19-payment-step-and-sale-edits.md) | Forma de pago en dos pasos (pagos mixtos: `PUT /orders/:id/payment`, `nextStep`, QR por la parte QR) y edición de ventas que cobra la diferencia (vista previa, réplica, deshacer, vuelta automática, web), listados/Excel/factura |
| [20-changelog-2026-12.md](20-changelog-2026-12.md) | Qué cambió el 1/12/2026 (gift cards, pagos mixtos, edición que cobra la diferencia), qué rompe y checklist del front |

Este índice cubre **todos** los controllers del backend — si un endpoint no
aparece en ninguno de estos archivos, no existe (o es nuevo y este doc
quedó desactualizado: avisá).

## El negocio, en una frase

Retail de ropa boliviano con tienda **online** y **sucursales físicas (POS)**.
El mismo backend sirve ambos canales — muchos endpoints se comportan distinto
según `OrderType` (`in_store` | `online`). Hay facturación electrónica
obligatoria (SIAT) integrada al flujo de venta. Todo el stock nuevo entra a
una **bodega principal** y de ahí se envía a las sucursales; una sucursal
puede **pedirle** a otra una prenda para un cliente, cobrándole o no un
anticipo al pedir.
