# Cambios en `develop` — diciembre de 2026

De lo más nuevo a lo más viejo. Todo lo de diciembre sale en el **mismo
despliegue**: cada sección suma sobre la anterior (la del 1/12 es la base).
Las secciones del 1/12 al 4/12 ya están en producción (desplegadas el 6/12).

## 17 de diciembre — glosa del QR sin número; las gift cards sin pagar vencen solas; la web anuncia los tipos que vienen

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | La **glosa del QR** de una gift card (tienda y web) es siempre **`GIFT CARD MONERO`**, sin el número. Un `gloss` mandado en el body se ignora | Ninguno (si mandaba `gloss`, se puede dejar de mandar) | [18](18-gift-cards.md) §2.2, §7 |
| 2 | **Plazo de pago**: una gift card `pending_payment` (tienda o web) se puede pagar hasta **`paymentExpiresAt`** (campo nuevo): 25 min (o lo configurado) desde que se creó o desde el último QR, lo que sea más tarde. Pasado el plazo es una **compra fallida**: generar QR, firmar el pago con tarjeta o descartarla → `409 … venció sin pagarse` (el cliente recibe `404` al descartar); un pago ya en camino (QR generado, formulario firmado) la activa igual. **Sin estado nuevo**: sigue `status: "pending_payment"`, con `paymentExpired: true` (antes solo decía si venció el último QR) y `canCancel: false`. Antes quedaban esperando el pago para siempre | **Nada obligatorio**. Opcional: cuenta regresiva con `paymentExpiresAt`; con `paymentExpired: true`, "El tiempo para pagar terminó, vuelve a comprarla" en vez de "generar otro QR" | [18](18-gift-cards.md) §2.4 |
| 3 | Las que **vencieron sin pagarse no se listan**: ni en `GET /gift-cards` (ni con `status=pending_payment`, que ahora son solo las que se pueden pagar) ni en su Excel ni en "mis gift cards". El cliente recibe **`404`** en `GET /web-page/gift-cards/:id` (si la paga tarde, vuelve a verse). El staff las encuentra con el valor nuevo del filtro **`status=payment_expired`** (o por su número) | Web: si el polling de la página de pago da `404`, mostrar "El tiempo para pagar terminó". Panel (opcional): opción "Vencidas sin pagar" en el filtro de estado | [18](18-gift-cards.md) §2.4, §3, §7 |
| 4 | **`GET /web-page/gift-cards/config` trae también los tipos activos cuya temporada todavía no empieza**, con `saleStatus: "scheduled"` y **`saleStartDate`** (campos nuevos en cada tipo, junto a `saleStatus: "on_sale"` de los que se venden hoy). Comprar uno `scheduled` sigue dando `409 … se vende desde el …` hasta su fecha. Los terminados y apagados siguen sin venir | **Web: con `saleStatus: "scheduled"`, mostrar "Disponible desde el 26/12" y desactivar el botón de comprar.** Si no, el cliente lo ve y al comprarlo recibe el `409` | [18](18-gift-cards.md) §7, §10.2 |

## 16 de diciembre — la tarjeta se ve en el chat de WhatsApp; descargar la imagen; QR más fácil para el lector (sin commitear)

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | `GET /web-page/gift-cards/view/:token` trae **`sharePreview`** (`title`, `description`, `imageUrl`, `imageWidth`, `imageHeight`, `imageType`; `null` si no está activa) y hay un endpoint nuevo y público **`GET /web-page/gift-cards/view/:token/preview`**: la tarjeta achicada (JPEG 800 × 612, ~50 KB) para `og:image` | En la página `/w/gift-cards/v/:token`, poner las **etiquetas Open Graph** con `sharePreview`, **armadas en el servidor** (WhatsApp no ejecuta JavaScript). Así, al mandar el enlace por WhatsApp, la imagen de la tarjeta se ve en el chat. Sin esto se sigue viendo solo el texto con el enlace | [18](18-gift-cards.md) §9, §13.1 |
| 2 | La imagen acepta **`?download=1`**: la manda como archivo (`gift-card-monero.jpg`) en vez de mostrarla. La página pública y "mis gift cards" traen **`imageDownloadUrl`** ya armada (`null` si no está activa) | Botón "Descargar" = enlace simple a `imageDownloadUrl`. No usar `<a download>` con `imageUrl`: entre dominios el navegador lo ignora y abre la imagen en otra pestaña | [18](18-gift-cards.md) §9 |
| 3 | **QR más fácil para el lector**: el enlace de las gift cards nuevas usa solo minúsculas y números (el lector teclea el QR y pierde teclas con Shift: se vio un enlace leído sin una "A" y con `@s://`). El backend acepta el enlace aunque el principio llegue cambiado (`@s://`, `/` como `7`) o en mayúsculas (Bloq Mayús). Las de antes siguen funcionando con su enlace | En el buscador del POS, detectar la gift card con la regex tolerante (`/gift-cards.*[A-Za-z0-9_-]{32}\/?$/i`) y juntar lo leído hasta el Enter antes de procesarlo (no tecla por tecla) | [18](18-gift-cards.md) §3 |

## 15 de diciembre — gift card por WhatsApp; tipos permanentes o de temporada

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | ⚠️ **`phone` obligatorio** al vender una gift card, en tienda (`POST /gift-cards`) y en la web (`POST /web-page/gift-cards`): sin él o inválido → `400`. Se devuelve normalizado (`"59170012345"`) | Campo celular obligatorio en el POS (pedirlo dos veces) y en la compra web. **Sin esto, vender gift cards da 400** | [18](18-gift-cards.md) §2, §7, §13 |
| 2 | Nuevo **`POST /gift-cards/:id/whatsapp`** (A, S, M, C; M/C su sucursal): devuelve `whatsappUrl` (`wa.me` al celular guardado con el mensaje escrito y el enlace de la tarjeta). Solo activa, sin vencer y sin usar (`409`); queda `whatsappSentAt` / `whatsappSentBy` | Botón "Enviar por WhatsApp" en la venta y el detalle (con `canSendWhatsapp`): abrir la pestaña **en el clic** y después ponerle la URL (si no, el navegador la bloquea), sin mostrarla ni guardarla. Reemplaza al botón "Compartir por WhatsApp" con `shareUrl` del POS (9/12), que ya no existía desde el 11/12 | [18](18-gift-cards.md) §13 |
| 3 | Nuevo **`PATCH /gift-cards/:id/phone`** (A, S, con nota). La vista trae `phone`, `phoneUpdatedAt`, `phoneUpdatedBy`, `phoneUpdateNote`, `previousPhone`, `canSendWhatsapp`, `whatsappSentAt`, `whatsappSentBy`; "mis gift cards" trae `phone` | "Corregir celular" solo para admin/supervisor | [18](18-gift-cards.md) §13 |
| 4 | **Tipos de gift card permanentes o de temporada**, como los descuentos: `saleStartDate` / `saleEndDate` (días `YYYY-MM-DD` en Bolivia, las dos o ninguna; `null` = permanente) en `POST`/`PATCH /gift-card-types`. Se vende solo dentro de las fechas (fuera → `409`), empieza y termina sola. La vista trae `saleStartDate`, `saleEndDate` y `saleStatus` (`inactive` / `scheduled` / `on_sale` / `ended`); nuevo filtro `?onSale=true`. La web (`config`) solo trae los que se venden hoy, con `saleEndDate`. Las ya vendidas no cambian | Admin: dos fechas opcionales ("Permanente" / "De temporada") y el estado. **POS: pedir los tipos con `?onSale=true&channel=in_store`** (con `active=true` aparecerían los programados y terminados). Web: "Disponible hasta el …" con `saleEndDate` | [18](18-gift-cards.md) §10.2 |

## 11 de diciembre — gift cards 100 % digitales: el personal no ve el código, QR con el enlace, imagen de la tarjeta, bono aleatorio

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | ⚠️ **El personal nunca ve el código ni el enlace** (ADMIN/SUPERVISOR y quien la vendió incluidos): `code` siempre `GC-****-XXXX` y `shareUrl: null` en todas las respuestas del staff (venta, lookup, listado, detalle, anulación). Completo solo para el dueño: "mis gift cards" (web) y la página pública | POS: sacar "imprimir/mostrar el código" y el botón de WhatsApp después de vender | [18](18-gift-cards.md) §0 |
| 2 | ⚠️ **`email` obligatorio** en `POST /gift-cards` (venta en tienda): es la única entrega | Campo obligatorio, pedirlo dos veces (que coincidan) | [18](18-gift-cards.md) §2 |
| 3 | **El QR de la tarjeta es su enlace** (`/w/gift-cards/v/<token>`). `POST /gift-cards/lookup`, `giftCard.code` del pago (tienda y web) y `code` de `void` aceptan **el enlace escaneado, el token o el código** | POS: escanear el QR con el lector y mandar lo leído tal cual (sin mostrarlo) | [18](18-gift-cards.md) §0, §3, §4, §5 |
| 4 | **Imagen de la tarjeta** (portada + datos + QR, 1600 × 1224 JPEG) armada por el backend: va en el correo (dentro y adjunta) y en el nuevo **`GET /web-page/gift-cards/view/:token/image`** (público). `imageUrl` en la página pública y en "mis gift cards" | Página pública y "mis gift cards": mostrar la imagen (con descargar); ya no hace falta generar el QR en el front | [18](18-gift-cards.md) §9 |
| 5 | Tipos: `imageUrl` se reemplaza por **`coverImageUrl`** (portada) y **`backgroundImageUrl`** (fondo de la información), subidas con `POST /multimedia`, 1600 × 600 (otra proporción → `400`). El config web trae `coverImageUrl` | Admin de tipos: subir las dos imágenes. Pasarle al diseñador la grilla de posiciones de §9 | [18](18-gift-cards.md) §9, §10 |
| 6 | **Bono aleatorio**: `bonusPercent` se elimina; un tipo tiene `bonusAmount` (fijo) **o** `bonusMin` + `bonusMax` (de 5 en 5, mínimo 5). El bono **se sortea al pagar la gift card**; mientras espera el pago trae el rango (`bonusMin`/`bonusMax`) y `bonusAmount: "0.00"` | Admin de tipos: fijo o rango. POS/web: mostrar "bono sorpresa de +40 a +55" | [18](18-gift-cards.md) §10.1 |
| 7 | `message` **máx. 150** (antes 300): se dibuja en el recuadro de la tarjeta | Ajustar el límite del campo | [18](18-gift-cards.md) §9 |
| 8 | Nuevos **`POST /gift-cards/:id/resend`** (A, S, M, C: reenviar al mismo correo) y **`PATCH /gift-cards/:id/email`** (A, S: corregir con nota y reenviar). La gift card trae `emailUpdatedAt`, `emailUpdatedBy`, `emailUpdateNote`, `previousEmail` | Botón "Reenviar" en el detalle; "Corregir correo" solo para admin/supervisor | [18](18-gift-cards.md) §12 |
| 9 | Nuevo **`POST /gift-card-types/preview`** (A, S): devuelve la imagen de la tarjeta con datos de ejemplo y la portada/fondo que se manden, **sin guardar nada** (mismas validaciones de imagen que al guardar) | En la pantalla del tipo: subir → vista previa → guardar | [18](18-gift-cards.md) §10 |
| 10 | Docs: dónde ve el cliente su código (correo, página de la tarjeta, "mis gift cards") y botón sugerido **"Usar en la tienda online"** en la página de la tarjeta → checkout con `?giftCard=<token>` (el paso de pago web acepta el token en `giftCard.code`) | Opcional: el cliente no tipea el código | [18](18-gift-cards.md) §9, [04](04-cart-checkout-payments.md) |
| 11 | **La imagen por partes**: la entera (`imageUrl`) ahora mide 1600 × 1224, con una franja blanca entre portada e información; nuevos **`imageCoverUrl`** / **`imageInfoUrl`** (`.../image?part=cover|info`, 1600 × 600 cada una) en "mis gift cards" y la página de la tarjeta. El correo muestra las dos partes con un espacio del color del correo y adjunta la entera | En la página: mostrar las dos partes con un `gap` (toma el color de la página); descargar/compartir con `imageUrl` | [18](18-gift-cards.md) §9 |
| 12 | **Saludo del correo**: con "Para" (`recipientName`) le habla a quien la recibe ("Hola María, Juan te regaló una Gift Card Monero…"); sin "Para", al comprador como antes. Además, pagar una gift card con QR o tarjeta ya no espera el correo: el cliente vuelve del banco al instante | POS: pedir "Para" (y "De parte de") cuando es un regalo. Nada más | [18](18-gift-cards.md) §9 |
| 13 | **Imagen de la tarjeta (14/12)**: el **recuadro del mensaje lo dibuja el backend, siempre blanco**, conservando tenues los adornos que el fondo tenía en su recuadro (el árbol); las letras de los datos salen claras u oscuras según el brillo del fondo (sirven fondos claros como el crema); las **líneas del marco y el recuadro de la fecha también los dibuja el backend**, con la fecha centrada adentro; **tipografías** libres parecidas a las del diseño (Playfair Display, Pinyon Script, Tinos) y el monto sin punto de miles ("2000 Bs.") | Nada en el front. El admin sube la portada y un fondo **solo con color y adornos** (sin textos, líneas ni recuadros) | [18](18-gift-cards.md) §9 |

## 9 de diciembre — gift card personalizada, enviada desde tienda y con su página; tipos de gift card; gift card en la web; bono; Excel de gift cards

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Venta en tienda (`POST /gift-cards`) y compra web (`POST /web-page/gift-cards`) aceptan **`recipientName`** (para quién), **`senderName`** (de parte de quién) y **`message`** (mensaje), opcionales (60 / 60 / 300 caracteres). Salen en el detalle, "mis gift cards", el correo y la página de la tarjeta | Campos nuevos en los dos formularios de venta; mostrarlos en el detalle | [18](18-gift-cards.md) §2, §9 |
| 2 | La venta en tienda acepta **`email`** opcional: apenas queda activa se le manda la tarjeta. El correo (tienda y web) ahora lleva la personalización y el enlace a la página de la tarjeta; el vencimiento muestra el último día que vale (antes mostraba un día de más) | Campo `email` en la venta del POS | [18](18-gift-cards.md) §2, §9 |
| 3 | Cada gift card nueva tiene **`shareUrl`**: `{FRONTEND_URL}/w/gift-cards/v/<token>`, solo donde ya viene el código completo. **Nuevo `GET /web-page/gift-cards/view/:token`** (público): los datos de esa página. `404` si no existe o no se pagó | **Página nueva** `/w/gift-cards/v/:token` (ruta a confirmar) con la tarjeta, el código y un QR del código (generado en el front). Botón "Compartir por WhatsApp" con `shareUrl` en el POS y la web | [18](18-gift-cards.md) §9 |
| 4 | **Tipos de gift card** (catálogo que configura el admin): nuevos `GET/POST/PATCH /gift-card-types`. **La venta en tienda y la compra web piden `typeId`** (obligatorio) y `amount` solo para un tipo de monto libre (fijo: se omite). `GET /web-page/gift-cards/config` trae `types` en vez de `minAmount`. La gift card trae `type: { id, name }` (cliente y página pública: `typeName`). Filtro `GET /gift-cards?typeId=`. `giftCardMinAmount` de `/settings` queda obsoleto | **Rompe** las dos ventas de gift card (aún no se usan en producción): elegir un tipo en vez de escribir un monto. Pantalla nueva de admin para los tipos. Quitar `giftCardMinAmount` de la configuración | [18](18-gift-cards.md) §10 |
| 5 | **Gift card en la web**: nuevo **`PUT /web-page/orders/:id/payment`** `{ method: qr \| card_online, giftCard? }` (customer / guest, opcional): con la orden ya creada en QR, aplicar o sacar una gift card y elegir QR o tarjeta para el resto. Responde `giftCardApplied`, `qrPaid` / `cardPaid` (lo que queda por pagar; `totalPrice` no cambia) y `nextStep` `qr` / `card` / `done` (la gift card pagó todo: la orden ya está `paid`). Solo desde QR: elegida la tarjeta, el pago queda fijo (`409`). Errores del código genéricos (`400 Código de gift card inválido`) y límite de intentos por IP (`429`). La gift card **no paga el envío** (lo indicó el contador): cubre como máximo las prendas, el envío va siempre por QR o tarjeta (`400` si `amount` supera las prendas), así que `done` solo sale en una orden sin envío | Campo "Código de gift card" en el checkout **antes** de elegir tarjeta; resumen total / gift card / a pagar; con `done` ir a "compra confirmada". Sin usarlo, el checkout queda como estaba | [04](04-cart-checkout-payments.md) "Paso de pago web", [18](18-gift-cards.md) §4.1 |
| 6 | `POST /payments/card/checkout-params` firma **`cardPaid`** (antes `totalPrice`): es lo mismo en una orden sin gift card. Un pago con tarjeta que llega con la orden vencida y cuya gift card ya no alcanza se confirma igual y lo que faltó queda en el campo nuevo **`giftCardShortfall`** de la orden (staff: cobrarlo o absorberlo) | Staff: mostrar `giftCardShortfall` si es > 0 en el detalle de la venta | [04](04-cart-checkout-payments.md) "Pago con tarjeta" |
| 7 | Excel de ventas: el envío de una venta web se resta del medio de dinero con que se pagó (la gift card ya no lo paga, #5) | Ninguno | — |
| 8 | **Bono por tipo**: `bonusAmount` (fijo, Bs) o `bonusPercent` (% de lo cobrado) en `/gift-card-types`, uno solo (`400` los dos). Se cobra y se factura al venderla solo `amount`; la tarjeta vale **`value`** = `amount` + `bonusAmount` y el saldo sale de ahí. Al usarla, la parte de bono (proporcional a lo usado) va como **descuento adicional** en la factura de la venta, y `montoGiftCard` lleva solo lo cobrado. Anularla devuelve `amount`. Campos nuevos: gift card `bonusAmount` + `value`; consumo `bonusAmount`; orden `giftCardBonus`; tipo `bonusAmount` + `bonusPercent` (también en el config web). Excel de ventas: columna nueva al final "Bono gift card" y fila "TOTAL BONO GIFT CARD (NO ES DINERO COBRADO)"; "Gift card" pasa a ser solo lo cobrado | Admin de tipos: los dos campos del bono. POS y web: mostrar el bono al elegir el tipo ("+Bs 50 de regalo") y **`value`** como valor de la tarjeta (detalle, mis gift cards, página pública) | [18](18-gift-cards.md) §10.1 |
| 9 | **Excel de gift cards**: nuevo `GET /gift-cards/export/exel` (A, S, M, C; M/C su sucursal) con los filtros del listado + `startDate`/`endDate` sobre la fecha de venta. Tres hojas: "Gift cards" (una fila por gift card, código enmascarado, con totales cobrado / devuelto / neto), "Por tipo" (seguimiento de cada tipo) y "Usos" (cada uso en una venta) | Botón "Descargar Excel" en el listado de gift cards, con los filtros que tenga puestos | [18](18-gift-cards.md) §11 |

## 7 de diciembre — para cancelar una venta facturada, primero se anula su factura; Excel con lo cobrado por medio

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | `POST /orders/cancel/:id` sobre una venta cobrada (`sent`/`paid`) con **factura viva** en cualquiera de sus versiones → **`409`**: `La venta #N tiene la factura N° X (VALIDADA): anúlala primero (POST /facturacion/facturacion/anulacion) y después cancela la venta`. Con `PENDIENTE`/`ENVIADA`/`OBSERVADA`: esperar a que SIAT la valide. Con `REVERTIDA`: no se puede cancelar. Antes se cancelaba y la factura quedaba válida. Una venta `pending` y la cancelación de una edición no cambian | Si el admin ya pedía anular antes de cancelar, nada. Si no: mostrar el `409` tal cual, o deshabilitar "Cancelar venta" mientras `factura` (o la de antes de la edición) esté viva y ofrecer "Anular factura" primero | [05](05-orders-lifecycle-and-pos.md) §6, [19](19-payment-step-and-sale-edits.md) |
| 2 | **Excel de ventas** (`GET /orders/export/exel`): cada venta trae, desde la columna I, **Efectivo / Tarjeta / QR / Gift card / Anticipo** = lo cobrado con cada medio en **toda** la venta (una editada: todas sus versiones), sin el envío. Las cinco suman el "Total" de la venta. Tarjeta = datáfono o tarjeta web (lo dicen "Tipo" y "Tipo Pago"). Las columnas de antes no se mueven | Ninguno (lo arma el backend, mismo endpoint). Avisar a quien lee el reporte | [19](19-payment-step-and-sale-edits.md) §7 |
| 3 | `POST /orders/in-store`: `payment_type` acepta solo `cash` / `card` / `qr` (o nada, para elegirlo después), como `PUT /orders/:id/payment`. `card_online` → `400` (antes se aceptaba y la venta quedaba sin poder confirmarse). Al facturar, `numeroTarjeta` solo viaja a SIAT si la factura va con tarjeta: una venta con datáfono se sigue facturando como efectivo, sin número | Ninguno (el POS no manda `card_online`) | — |

## 6 de diciembre — el correo de aviso ya no corta una anulación; factura completa en la gift card

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Anular una factura (`POST /facturacion/facturacion/anulacion`), revertir su anulación (`POST /facturacion/facturacion/reversion`) o anular una gift card (`POST /gift-cards/:id/void`) responden **éxito** aunque falle el correo de aviso al cliente: SIAT ya lo hizo y la factura queda `ANULADA` / `VALIDADA`. Antes el error del correo llegaba como error de la operación, aunque SIAT la había hecho (y el void de una gift card quedaba a medias) | Ninguno: si antes mostraban ese error, ya no aparece. El aviso que no salió solo queda en el log del backend | — |
| 2 | El detalle de una gift card (`GET /gift-cards/:id`, y las respuestas de crear, `lookup`, `void` y `cancel`) trae la **factura de emisión completa con sus `detalles`**, igual que `factura` en `GET /orders/:id`. Antes: solo `{ id, numeroFactura, cuf, estado, codigoEmision, fechaEmision }` (esos campos siguen) | Ninguno obligatorio (solo agrega campos). Se puede mostrar/imprimir la factura desde la gift card como desde una venta. El listado `GET /gift-cards` no cambia | [18](18-gift-cards.md) detalle |
| 3 | Arreglado: anular una gift card (`POST /gift-cards/:id/void`) y devolver el anticipo de un pedido (`POST /branch-transfers/requests/:id/refund`) respondían `500` desde el despliegue (no quedaba nada a medias) | Ninguno: reintentar las que fallaron | — |

## 4 de diciembre — factura anulada de una venta editada, `amountDue` y `facturaAnulableHasta`

### Qué cambió

| # | Cambio | Impacto en el front | Detalle |
|---|---|---|---|
| 1 | Después de anular la factura vieja de una venta editada, la venta **la sigue mostrando** en `factura` (`ANULADA`, `facturaDesactualizada: true`), como una venta sin editar: desde ahí "Volver a facturar" o "Revertir anulación". Antes quedaba `factura: null` y no se podía revertir desde la venta | Mostrar "Revertir anulación" con la `factura` `ANULADA` también en ventas editadas | [07](07-branches-daily-cash-billing.md) "Factura de una venta editada" |
| 2 | Revertir una anulación cuando **otra versión** de la venta ya tiene una factura válida → **`400 No se puede revertir la anulación de la factura X: la venta #N ya tiene la factura F (…)`**. Antes dejaba dos facturas válidas por la misma venta. Vale también desde el panel SIAT | Mostrar el `400` | [07](07-branches-daily-cash-billing.md) "Factura de una venta editada" |
| 3 | Nuevo **`amountDue`** en `GET /orders` y `GET /orders/:id`: lo que falta cobrar de una venta `pending` = `totalPrice − advanceApplied − editCredit` (en una réplica, la diferencia: el mismo número que `pendingEdit.amountDue`); `null` si no está `pending` | Usarlo al cobrar una réplica en vez de calcular `totalPrice − editCredit` (que se olvida del anticipo de un pedido) | [19](19-payment-step-and-sale-edits.md) §1 |
| 4 | Nuevo **`facturaAnulableHasta`** en `GET /orders` y `GET /orders/:id`: plazo del SIN para anular la `factura` mostrada (día 9 del mes siguiente a la emisión; instante exclusivo = inicio del día 10 en Bolivia). Viene con la factura `VALIDADA` (anular) o `ANULADA` (revertir); si no, `null` | Usarlo en vez de calcular el día 9 en el front | [07](07-branches-daily-cash-billing.md) "Factura de una venta editada" |
| 5 | **Web — "Mis órdenes"** (`GET /web-page/customers/order/:id`): el detalle de una orden editada trae `facturaDesactualizada` (ya desde el 3/12) y, por el #1, su `factura` puede venir `ANULADA` mientras el staff emite la nueva | Aviso "Factura emitida antes del cambio de tu pedido" | [08](08-customer-account.md) "Mis órdenes" |
| 6 | Gift cards: `giftCardCodigoProductoSin` y `giftCardUnidadMedida` en `/settings` traen por defecto **`99100`** y **`58`** (antes `null`). En una base que ya tenía la configuración creada quedan como estaban hasta que A/S los guarde con `PATCH /settings` | La configuración de gift cards tiene que mostrar y dejar editar los dos códigos (vienen de `GET /settings`; el front no precarga nada) | [18](18-gift-cards.md) §1 |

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
- [ ] **Celular obligatorio** al vender (dos veces, `+591` por defecto) —
      sin él la venta da `400` (15/12).
- [ ] Botón "Enviar por WhatsApp" con `canSendWhatsapp` (venta, detalle,
      listado): abrir la pestaña en el clic y después la `whatsappUrl`
      ([18](18-gift-cards.md) §13); mostrar `whatsappSentBy` / `whatsappSentAt`.
- [ ] Admin: "Corregir celular" con nota (A/S).
- [ ] **Escanear la gift card con el lector** en el buscador del POS (como
      las prendas): si lo leído es un enlace `/w/gift-cards/v/<token>`,
      `POST /gift-cards/lookup` en vez de buscar prendas, y usar lo leído en
      el pago ([18](18-gift-cards.md) §3).
- [ ] Página `/w/gift-cards/v/:token`: etiquetas Open Graph con
      `sharePreview`, armadas en el servidor, para que la tarjeta se vea en
      el chat de WhatsApp ([18](18-gift-cards.md) §13.1, 16/12).
- [ ] Botón "Descargar" de la tarjeta (página pública y "mis gift cards")
      con `imageDownloadUrl` ([18](18-gift-cards.md) §9, 16/12).
- [ ] Tipos permanentes o de temporada: fechas en el formulario del tipo y
      `saleStatus` en la lista del admin; el POS pide `?onSale=true`
      ([18](18-gift-cards.md) §10.2, 15/12).

**Gift cards (web)**
- [ ] Compra con `GET /web-page/gift-cards/config` (ocultar con
      `enabled: false`); **celular obligatorio** (15/12).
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
