# Gift cards

Una gift card es un **valor prepagado al portador**: quien tiene el código
(o su QR, o su enlace) puede gastar su saldo. **Desde el 11/12 son 100 %
digitales**: le llegan al cliente por correo como una imagen (portada +
datos + QR, §9) y **el personal nunca ve el código ni el enlace** (§0). Se **vende** en tienda (POS) y en la web; se **usa**
como parte del pago de una venta, en tienda (cualquier sucursal, §4) o en la
web (§4.1, desde el 2026-12-09).

> La **venta** está **apagada** hasta que un ADMIN/SUPERVISOR la encienda en
> `PATCH /settings` (§1). Apagada, vender una gift card (tienda o web),
> generar su QR o pagarla con tarjeta da `409 La venta de gift cards está
> desactivada`. **Usar** las ya pagadas nunca se apaga: el cliente pagó por
> ellas.

Resumen de endpoints:

| Endpoint | Roles | Para qué |
|---|---|---|
| `GET /settings` / `PATCH /settings` | A, S, M, C / A, S | configuración (§1) |
| `GET /gift-card-types` / `GET /gift-card-types/:id` | A, S, M, C | catálogo de tipos (§10) |
| `POST /gift-card-types` / `PATCH /gift-card-types/:id` | A, S | configurar los tipos (§10) |
| `POST /gift-cards` | M, C | vender en tienda (§2) |
| `POST /payments/generate-qr/gift-card/:id` | M, C | QR de una vendida en tienda por QR (§2.2) |
| `POST /gift-cards/lookup` | A, S, M, C | buscar por código: saldo y estado (§3) |
| `GET /gift-cards` | A, S, M, C | listado (§3) |
| `GET /gift-cards/:id` | A, S, M, C | detalle con sus consumos (§3) |
| `PUT /orders/:id/payment` (`giftCard`) | M, C | pagar una venta con gift card (§4) |
| `PUT /web-page/orders/:id/payment` (`giftCard`) | customer / guest | pagar una compra web con gift card (§4.1) |
| `POST /web-page/gift-cards/lookup` | customer / guest | consultar el saldo antes de comprar, sin gastarla (§4.2) |
| `POST /gift-cards/:id/cancel` | M, C | descartar una vendida por QR que no se va a pagar (§2.3) |
| `POST /gift-cards/:id/void` | M, C | anular y devolver la plata (§5) |
| `POST /gift-cards/:id/resend` | A, S, M, C | reenviar la tarjeta al mismo correo (§12) |
| `PATCH /gift-cards/:id/email` | A, S | corregir un correo mal tipeado y reenviarla (§12) |
| `POST /gift-cards/:id/whatsapp` | A, S, M, C | enlace para mandarla por WhatsApp desde la tienda (§13) |
| `PATCH /gift-cards/:id/phone` | A, S | corregir el celular (§13) |
| `POST /gift-cards/:id/facturar(-contingencia)` | A, S, M, C | reintentar la factura de emisión (§6) |
| `GET /web-page/gift-cards/config` | público | si se venden y los tipos (§7) |
| `POST /web-page/gift-cards` | customer / guest | comprar en la web (§7) |
| `GET /web-page/gift-cards` / `GET /web-page/gift-cards/:id` | customer / guest | "mis gift cards" (§7) |
| `POST /payments/generate-qr/web-gift-card/:id` | customer / guest | QR de una comprada en la web (§7) |
| `POST /payments/card/gift-card/checkout-params` | customer / guest | pagar con tarjeta en la web (§7) |
| `POST /web-page/gift-cards/:id/cancel` | customer / guest | descartar una suya sin pagar (§7) |
| `GET /web-page/gift-cards/view/:token` | **público, sin login** | la página de la tarjeta para quien la recibe (§9) |
| `GET /web-page/gift-cards/view/:token/image` | **público, sin login** | la imagen de la tarjeta (JPEG, §9): entera, o `?part=cover` / `info` |
| `GET /web-page/gift-cards/view/:token/preview` | **público, sin login** | la vista previa del enlace para `og:image` (JPEG 800 × 612, §13.1) |

## 0. Conceptos

- **Código**: `GC-XXXX-XXXX` (8 caracteres al azar, sin 0/O ni 1/I/L para
  que se dicte sin confusión). El backend lo acepta con o sin guiones o
  espacios, en mayúsculas o minúsculas (`gc 7k3p9qxm` sirve).
- **Estados** (`status`):
  - `pending_payment`: creada, esperando el pago (QR o tarjeta). **El
    código no se muestra** (`code: null`): todavía no vale nada.
  - `active`: cobrada; se puede usar.
  - `voided`: anulada (la plata se devolvió).
  - `cancelled`: descartada **sin haberse pagado nunca** (no hubo plata ni
    factura). Como `pending_payment`, sin código (`code: null`).
- **Vencida** no es un estado: una `active` con `expiresAt` pasado. La
  respuesta trae `expired: true`. `expiresAt: null` = no vence. Vale hasta
  el **fin del día** en Bolivia: `expiresAt` es la medianoche siguiente, así
  que para mostrar "vence el …" hay que restarle un instante (o mostrar el
  día anterior a esa fecha en hora de Bolivia).
- **QR**: la tarjeta lleva un QR con **su enlace**
  (`{FRONTEND_URL}/w/gift-cards/v/<token>`), no el código. Todo lo que pide
  "el código" (buscar, pagar, anular) acepta **el código, el enlace escaneado
  o el token**: en caja se escanea el QR con el lector y se manda lo leído
  tal cual.
- **Saldo**: nunca se guarda, se calcula. `amount` = lo cobrado;
  `bonusAmount` = el bono (§10.1); `value` = `amount + bonusAmount`;
  `used` = lo aplicado en ventas **vigentes**; `balance` = `value − used`;
  `available` = lo que se puede gastar **ahora** (el saldo si está activa y
  sin vencer, si no `0`); `expiredBalance` = saldo que quedó sin usar al
  vencer. Si se cancela o vence la venta que la usó, el saldo vuelve solo.
- **Canal** (`channel`): `in_store` (vendida en el POS) o `online` (comprada
  en la web).
- **Montos**: strings con 2 decimales (`"300.00"`), como el resto de la API.

### Quién ve el código completo

El código es el valor de la tarjeta. **Desde el 11/12, el personal nunca lo
ve**: ADMIN, SUPERVISOR, quien la vendió y quien la busca en caja reciben
siempre `GC-****-9QXM`, y **sin `shareUrl`** (el enlace abre la página con el
código completo). Completo solo para su dueño: el cliente web que la compró
("mis gift cards") y la página pública de la tarjeta (quien tiene el enlace).
Cada respuesta trae `code` (lo que te toca ver) y `maskedCode` (siempre
enmascarado): mostrá `code` tal cual. Ambos son `null` en una
`pending_payment` o `cancelled` (nunca se pagó: el código no vale nada).

⚠️ **Cambio para el POS**: ya no se muestra ni se imprime el código al
vender. La tarjeta le llega al cliente por correo, que pasa a ser
obligatorio (§2). **Única excepción (15/12)**: el botón "Enviar por
WhatsApp" (§13) pide un enlace `wa.me` que lleva el de la tarjeta, siempre
al celular registrado y con resguardos.

## 1. Configuración (`/settings`)

Campos nuevos en `GET /settings` y `PATCH /settings` (este último solo
ADMIN/SUPERVISOR):

| Campo | Tipo | Por defecto | Qué es |
|---|---|---|---|
| `giftCardsEnabled` | boolean | `false` | interruptor de la **venta**. Apagado: vender (tienda o web), generar el QR de una que espera el pago y pagarla con tarjeta dan `409`. Las ya pagadas **se siguen usando** |
| `giftCardValidityMonths` | entero 1–120 o `null` | `12` | vigencia desde que se cobra; `null` = no vence. Solo afecta a las que se cobren desde ahora |
| `giftCardMinAmount` | string / número | `"300.00"` | **OBSOLETO desde el 9/12**: ya no se usa al vender (el monto lo pone cada tipo, §10). Sacarlo de la pantalla de configuración |
| `giftCardCodigoProductoSin` | entero o `null` | `99100` | código de producto SIN de la factura de emisión ("OTROS PRODUCTOS O SERVICIOS ALCANZADOS POR EL IVA"; el contador lo puede cambiar). `null` = no se pueden vender |
| `giftCardUnidadMedida` | entero o `null` | `58` | unidad de medida SIAT de esa línea ("UNIDAD (SERVICIOS)"; el contador la puede cambiar). `null` = no se pueden vender |

**Sin los dos códigos SIAT no se puede vender** (`409 … no tienen configurado
el código de producto SIN y la unidad de medida`), aunque esté encendido:
la venta se factura sola (§6) y no se podría. **La pantalla de configuración
tiene que mostrar y dejar editar los dos códigos** (aunque vengan con valor:
en una base creada antes del 4/12 llegan `null` hasta que se guarden). En la
pantalla de configuración, mandar `null` en `giftCardValidityMonths` = "no
vence".

Los valores "por defecto" de esta tabla los pone la base al crear la
configuración; el front no tiene que conocerlos ni precargarlos: muestra lo
que devuelve `GET /settings`.

## 2. Vender en tienda

```
POST /gift-cards                                            (M, C)
{
  "typeId": 2,                          // tipo del catálogo (§10)
  "amount?": 5000,                      // solo si el tipo es de monto libre
  "payment_type": "cash" | "card" | "qr",
  "billing": { "ci": "1234567", "name": "Juan Pérez", "codigoTipoDocumentoIdentidad": 1, "email?": "...", "phone?": "...", "complemento?": "..." },
  "recipientName?": "María",            // para quién es (máx. 60)
  "senderName?": "Juan",                // de parte de quién (máx. 60)
  "message?": "¡Feliz Navidad!",        // mensaje, con saltos de línea (máx. 150)
  "email": "cliente@gmail.com",         // OBLIGATORIO: a dónde mandarle la tarjeta (§9)
  "phone": "70012345"                   // OBLIGATORIO (15/12): celular del cliente, para WhatsApp (§13)
}
```

- Entra en **la caja abierta de quien vende** (sin caja → `409 No tienes una
  caja abierta: ábrela para vender una gift card`).
- `billing.name` es **obligatorio** (`400`): la factura de emisión se emite
  sola y sin nombre no saldría.
- `typeId`: un tipo que se vende hoy en tienda (`GET /gift-card-types?onSale=true&channel=in_store`; fuera de su temporada → `409`, §10.2). El monto lo pone el tipo: en uno de monto fijo no se manda `amount` (si viene distinto → `400`); en uno libre es obligatorio y dentro de su rango (`400 El monto mínimo de la gift card "Gold VIP" es Bs 5000.00`). Tipo apagado o solo web → `409`; agotado → `409 La gift card "…" está agotada`; inexistente → `404`.
- `card` = datáfono. La tarjeta online no se usa en tienda.
- Personalización (`recipientName`, `senderName`, `message`): opcional; se
  muestra en el detalle, el correo y la página de la tarjeta (§9). Un texto
  de solo espacios queda vacío.
- `email`: **obligatorio** (`400` sin él o inválido): es la única forma de
  entregar la tarjeta. Apenas quede activa (al venderla en efectivo o
  datáfono; con QR, al pagarse) se le manda la tarjeta (§9). **Pedirlo dos
  veces en el POS** (que coincidan): si se tipea mal, la tarjeta le llega a
  otra persona, y solo ADMIN/SUPERVISOR pueden corregirlo (§12).
- `phone`: **obligatorio** desde el 15/12 (`400` sin él o inválido). Ver
  formatos en §13; la respuesta lo devuelve normalizado (`"59170012345"`).
  También conviene pedirlo dos veces: solo ADMIN/SUPERVISOR lo corrigen.

### 2.1 Efectivo o datáfono

Queda `active` en el acto y la plata entra en la caja. La tarjeta le llega
al cliente por correo; la respuesta trae el código **enmascarado** (no hay
nada que imprimir ni entregar). Mostrar "Te enviamos la gift card a
cliente@…". La factura se emite sola después (§6).

### 2.2 QR

Queda `pending_payment`, sin código. Después:

```
POST /payments/generate-qr/gift-card/:id                    (M, C — de su sucursal)
(body vacío: un `gloss` que se mande se ignora)
→ { ...datos del QR de BNB, "gloss": "GIFT CARD MONERO", "giftCardId": 12, "qrExpiresAt": "..." }
```

- La glosa del QR es **siempre `GIFT CARD MONERO`**, sin el número de la
  gift card (17/12).
- El pago entra en la caja de **quien genera el QR**, que tiene que estar
  abierta. Mientras ese QR esté vivo, esa caja **no se puede cerrar** a mano
  (`409 No se puede cerrar la caja: hay QR de gift cards sin pagar #12 …`).
- Generar otro QR anula los anteriores en el banco.
- Para saber si se pagó: **pollear `GET /gift-cards/:id`** hasta
  `status: "active"`. Ahí sale el correo al cliente (el código sigue
  enmascarado para el POS).
- **Plazo para pagarla** (17/12): `paymentExpiresAt` = 25 minutos (o lo que
  esté configurado) desde que se creó **o** desde el último QR, lo que sea
  más tarde. Cada QR nuevo lo alarga, pero solo se puede generar antes de que
  venza. Ver §2.4.
- `paymentExpired: true` = **se pasó el plazo**: ya no se puede pagar
  (generar otro QR → `409`). Hay que venderla de nuevo. El `status` sigue
  diciendo `pending_payment`; mirar `paymentExpired`.
- Un pago que llega tarde **igual la activa** (una gift card no aparta stock).
- Errores: `404` (no existe o es de otra sucursal), `409` si ya no espera el
  pago (`… ya está pagada`, `… se descartó sin pagar` o `… ya se pagó y está
  anulada`), `409 La gift card #N venció sin pagarse: hay que venderla de
  nuevo`, `409 … no se paga por QR`,
  `409 La venta de gift cards está desactivada`, `409` sin caja.

### 2.3 Descartar una que no se va a pagar

Si el cliente se va sin pagar el QR, se puede **descartarla** en el momento
(libera la caja: su QR vivo traba el cierre). Si nadie la descarta, **vence
sola** al pasar el plazo (§2.4) y deja de aparecer en el listado:

```
POST /gift-cards/:id/cancel                                 (M, C — de su sucursal)
(sin body)
→ GiftCard (status "cancelled", con cancelledAt/cancelledBy)
```

- Solo una `pending_payment` vendida en tienda de **su** sucursal (otra →
  `404`; ya pagada, descartada o anulada → `409` con el motivo: `… ya está
  pagada`, `… se descartó sin pagar`, `… ya se pagó y está anulada`).
- Anula sus QR en el banco **antes** de descartarla. Si uno ya se pagó →
  `409 El QR … de la gift card #N ya se pagó: se confirma con ese pago` (no
  se descarta: ese pago la activa; pollear el detalle). Banco caído o que no
  lo anuló → `409 … vuelve a intentarlo`.
- Si mientras tanto se generó otro QR → `409 … mientras se descartaba:
  vuelve a intentarlo`.
- No hay plata ni factura de por medio. Libera la caja (ya no hay QR vivo).
- Mostrar el botón "Descartar" con `canCancel: true`.
- Una que ya **venció sin pagarse** no se descarta (`canCancel: false`;
  `409 La gift card #N venció sin pagarse: no hace falta descartarla`).

### 2.4 Plazo de pago: las que no se pagan vencen solas (nuevo 17/12)

Una gift card `pending_payment` (tienda o web) se puede pagar hasta
`paymentExpiresAt`: 25 minutos (o lo que esté configurado) desde que se creó
o desde el último QR generado, lo que sea más tarde. Pasado ese momento es
una **compra fallida**:

- **No aparece** en el listado del staff, en su Excel ni en "mis gift
  cards" del cliente. El staff puede buscarlas a propósito con
  `GET /gift-cards?status=payment_expired`, o abrir una por su número.
- **El cliente ya no la ve**: `GET /web-page/gift-cards/:id` → `404`.
- Generar un QR, firmar el pago con tarjeta o descartarla → `409` (el
  cliente recibe `404` al descartar).
- Un pago que llega **después** del plazo (un QR ya generado, un formulario
  de tarjeta ya firmado) **igual la activa**, y vuelve a verse normal.
- En la base de datos y en las respuestas sigue `status: "pending_payment"`.
  No hay un estado nuevo: la que venció se reconoce por
  `paymentExpired: true`.

## 3. Consultar

### Por código

```
POST /gift-cards/lookup                                     (A, S, M, C)
{ "code": "https://.../w/gift-cards/v/Xk2…" }   // lo que leyó el lector del QR, o el código que dicta el cliente
→ GiftCard   (código enmascarado)
```

`code` acepta **el enlace escaneado del QR, el token o el código** (con o
sin guiones, en cualquier mayúscula). Va en el **body**, nunca en la URL
(quedaría en logs e historial). Busca en **todas las sucursales**.
Inexistente o con formato inválido → `404 Gift card no encontrada`. Úsalo
antes de cobrar con ella (mostrar `available`) o de anularla. **Guardá lo
escaneado (sin mostrarlo) y mandalo tal cual** en el pago (§4) o la
anulación (§5).

### Escanear con el lector (como las prendas)

El cajero **no tipea el código**: escanea el QR de la tarjeta (en el
celular del cliente o impresa) con el mismo lector de las prendas. Las
etiquetas de prendas traen `<qr>123</qr>`; el QR de una gift card trae **su
enlace** (`https://…/w/gift-cards/v/<token de 32 caracteres>`) — es un
enlace y no una etiqueta `<giftcard>` para que el cliente, con la cámara de
su celular, abra su tarjeta. El backend acepta ese enlace tal cual en
`lookup`, en el pago y en la anulación.

En el **buscador general del POS** (donde se escanean las prendas), antes
de buscar prendas:

```ts
// tolerante (16/12): el lector puede cambiar o perder las teclas con Shift
// ("@s://" en vez de "https://", o "/" como "7" en un teclado en español)
// y escribir en mayúsculas con Bloq Mayús. Basta con "gift-cards" + 32
// caracteres al final; el backend hace lo mismo
const GIFT_CARD_LINK = /gift-cards.*[A-Za-z0-9_-]{32}\/?$/i;

async function onScan(raw: string) {
  if (GIFT_CARD_LINK.test(raw)) {
    input.value = '';                 // no dejar el enlace a la vista: vale como el código
    const card = await api.post('/gift-cards/lookup', { code: raw });
    scannedGiftCard = raw;            // en memoria, para el pago (§4) o la anulación (§5)
    mostrarGiftCard(card);            // saldo `available`, vencimiento, "Usar en esta venta"
    return;
  }
  buscarPrendas(raw);                 // <qr>123</qr> o texto, como siempre
}
```

- "Usar en esta venta" manda `scannedGiftCard` en `giftCard.code` de
  `PUT /orders/:id/payment` (§4).
- En el campo de gift card del cobro y en "Anular gift card", lo mismo: el
  lector escribe el enlace + Enter y se manda tal cual; limpiar el campo
  (o usar `type="password"`) para que no quede a la vista.
- Si el cliente no tiene el QR a mano, sigue sirviendo dictar el código
  (`GC-XXXX-XXXX`, con o sin guiones, en cualquier mayúscula).
- **El lector teclea el enlace como un teclado**, y las teclas con Shift
  (mayúsculas, `_`, `:` y, en español, `/`) son las que más se pierden o se
  cambian. Desde el 16/12:
  - las gift cards **nuevas** tienen el enlace solo con minúsculas y números
    (casi sin Shift);
  - el backend acepta el enlace aunque el principio llegue cambiado
    (`@s://…`, `/` como `7`) o todo en mayúsculas (Bloq Mayús);
  - lo que **no** se puede arreglar es una letra **perdida** del token: ahí
    responde `404`. Si pasa seguido, configurar en el lector una pausa entre
    caracteres de 10–20 ms ("inter-character delay", en las hojas de
    códigos del manual) y que su distribución de teclado sea la del
    equipo. Las gift cards de antes del 16/12 siguen con el enlace viejo
    (mayúsculas y `_`): son las más sensibles a esto.
- **No procesar las teclas una por una** mientras el lector escribe
  (búsquedas en cada tecla, re-renders pesados, atajos de teclado): el
  lector escribe muy rápido y la página puede perder caracteres. Juntar lo
  leído hasta el Enter y recién ahí llamar a `onScan`.

### Listado

```
GET /gift-cards?page=&limit=&search=&branchId=&status=&validity=&channel=&issuedById=&voidedById=
```

- MANAGER/CASHIER ven las de **su** sucursal (`branchId` se ignora);
  ADMIN/SUPERVISOR todas o las de `?branchId=`.
- `search`: el número (`12` o `#12`) o los **últimos 4** caracteres del
  código (`9QXM`). Otro texto → lista vacía. El código completo se busca con
  `lookup`.
- `status`: `pending_payment` (solo las que todavía se pueden pagar) |
  `active` | `voided` | `cancelled` | `payment_expired` (las que vencieron
  sin pagarse, §2.4: es solo un valor del filtro, en las respuestas siguen
  diciendo `pending_payment`). **Sin filtro, las vencidas sin pagar no
  aparecen** (desde el 17/12); el Excel sigue el mismo filtro y las muestra
  como "Venció sin pagar".
- `validity` (solo activas): `valid` = sin vencer, `expired` = vencidas.
- `channel`: `in_store` | `online`.
- `issuedById` (quién la vendió), `voidedById` (quién la anuló).
- Paginado estándar (`{ data, meta }`), de la más nueva a la más vieja. Cada
  fila trae `factura: { id, numeroFactura, estado } | null`.

### Detalle

```
GET /gift-cards/:id                       (MANAGER/CASHIER: solo de su sucursal, si no 404)
```

Forma de una gift card (listado, detalle, lookup, venta y anulación):

```jsonc
{
  "id": 12,
  "code": "GC-****-9QXM",          // el personal lo ve siempre enmascarado (§0); null si pending_payment/cancelled
  "maskedCode": "GC-****-9QXM",    // null si pending_payment/cancelled
  "shareUrl": null,                // el personal nunca recibe el enlace (§0)
  "recipientName": "María", "senderName": "Juan", "message": "¡Feliz Navidad!",  // null si no se pusieron
  "email": "cliente@gmail.com",    // a dónde se mandó (obligatorio en tienda desde el 11/12)
  "emailUpdatedAt": null,          // la última corrección del correo (§12); null = nunca
  "emailUpdatedBy": null,          // { id, name } del ADMIN/SUPERVISOR que lo corrigió
  "emailUpdateNote": null,
  "previousEmail": null,           // el correo que tenía antes de la corrección
  "amount": "300.00",              // lo cobrado (factura, caja, devolución al anularla)
  "bonusAmount": "0.00",           // el bono que regala la tienda (§10.1); 0.00 = sin bono o todavía sin pagar
  "bonusMin": null, "bonusMax": null,   // el rango del bono (se sortea al pagarla; fijo = iguales)
  "type": { "id": 2, "name": "Clásica" },   // el tipo con que se vendió (nombre de ese momento); null si es de antes del catálogo
  "status": "active",              // pending_payment | active | voided | cancelled
  "channel": "in_store",           // in_store | online
  "paymentType": "cash",           // cash | card | qr (tienda) — qr | card_online (web)
  "createdAt": "...",
  "activatedAt": "...",            // cuándo se cobró (null si pending_payment)
  "expiresAt": "2027-11-26T04:00:00.000Z", // medianoche de Bolivia en que deja de valer
                                   // (cobrada el 25/11/2026 con 12 meses → vale todo el 25/11/2027:
                                   // mostrar "vence el 25/11/2027"). null = no vence
  "value": "300.00",               // lo que vale: amount + bonusAmount (mostrar este como valor)
  "used": "120.00",
  "balance": "180.00",             // value − used
  "expired": false,
  "available": "180.00",
  "expiredBalance": "0.00",
  "canVoid": false,                // ver §5
  "qrExpiresAt": null,             // solo pending_payment: hasta cuándo vale el último QR
  "paymentExpiresAt": null,        // nuevo 17/12, solo pending_payment: hasta cuándo se puede pagar (§2.4)
  "paymentExpired": null,          // solo pending_payment: true = venció sin pagarse, ya no se puede pagar (§2.4)
  "branch": { "id": 2, "name": "Monero Centro" },   // la que la vendió / la elegida en la web
  "billing": { "id": 5, "ci": "1234567", "name": "Juan Pérez", "complemento": null },
  "issuedBy": { "id": 7, "name": "Ana" },           // null en la web
  "voidedBy": null,
  "voidedAt": null,
  "voidNote": null,
  "canCancel": false,              // true solo si pending_payment y sin vencer: se puede descartar (§2.3)
  "cancelledAt": null,             // descartada sin pagar
  "cancelledBy": null,             // { id, name } del cajero; null si la descartó el cliente web
  "factura": {                     // factura de emisión actual COMPLETA; null si todavía no hay.
                                   // Misma forma que la `factura` de GET /orders/:id: todas sus
                                   // columnas (montoTotal, nombreRazonSocial, numeroDocumento,
                                   // codigoMetodoPago, leyenda, fechaEmision, cuf, estado…) + `detalles`
    "id": 900, "numeroFactura": 321, "cuf": "...", "estado": "VALIDADA",
    "codigoEmision": "...", "fechaEmision": "...", "montoTotal": "300.00", "...": "...",
    "detalles": [                  // una sola línea: GC-001 "GIFT CARD – FACTURA PREPAGADA"
      { "codigoProducto": "GC-001", "descripcion": "GIFT CARD – FACTURA PREPAGADA", "cantidad": 1, "...": "..." }
    ]
  },                               // (el listado sigue con la corta: { id, numeroFactura, estado })
  "redemptions": [                 // solo en el detalle y la anulación
    {
      "id": 3, "amount": "120.00", "createdAt": "...",
      "bonusAmount": "0.00",       // de amount, la parte de bono (va como descuento en la factura de la venta)
      "voidedAt": null,            // con fecha = ese consumo se reemplazó (cambió la forma de pago
                                   // de la venta o se canceló la edición): no cuenta en el saldo
      "counted": true,             // si cuenta en el saldo (`used`): misma regla que el backend
      "order": {
        "id": 812,                 // la versión donde se cobró (para abrir el detalle)
        "saleId": 800,             // el número de la venta: MOSTRAR ESTE
        "status": "completed_edition", // el estado de esa versión
        "saleStatus": "sent",      // el estado de la venta (su versión vigente): MOSTRAR ESTE
        "branch": { "id": 2, "name": "Monero Centro" }
      }
    }
  ]
}
```

En los consumos, **`counted`** dice si sigue descontando saldo: `false` si
el consumo se reemplazó (`voidedAt`) o la venta se canceló o venció, aunque el
consumo figure. Mostrá la venta con **`order.saleId`** y **`order.saleStatus`**:
si la venta se editó, el consumo queda en la versión donde se cobró (la
original, que pasa a `completed_edition`, o la réplica si la diferencia se
pagó con esta gift card), pero la venta es una sola
([19](19-payment-step-and-sale-edits.md) §6.8).

## 4. Usarla para pagar una venta en tienda

La gift card **ya no se manda al crear la venta**: va en el paso de pago,
junto con el efectivo, datáfono o QR. Ver
[19-payment-step-and-sale-edits.md](19-payment-step-and-sale-edits.md) §2:

```
PUT /orders/:id/payment
{
  "payments": [ { "method": "cash", "amount": 200 } ],
  "giftCard": { "code": "<lo escaneado del QR>", "amount?": 300 }
}
```

`giftCard.code` acepta el enlace escaneado del QR (lo normal en caja), el
token o el código.

- **Una gift card por venta.** Sin `amount` usa todo lo que alcance (su
  saldo, hasta lo que quede por cobrar). Con `amount`, exactamente eso.
- `payments` reparte **el resto**: total − anticipo del pedido − gift card.
  Si la gift card paga todo, `payments: []`.
- Repetir el `PUT` reemplaza todo: la gift card anterior se libera. Para
  sacarla, mandar el `PUT` sin `giftCard`.
- La venta guarda lo aplicado en `giftCardApplied` y `paymentMethods` incluye
  `"giftCard"`.
- Si la venta se cancela o vence, el saldo vuelve a la gift card solo.
- Se puede usar **aunque la venta de gift cards esté apagada**
  (`giftCardsEnabled: false`): no mostrar el campo según ese interruptor.

Errores de la gift card en ese `PUT`:

| Respuesta | Cuándo |
|---|---|
| `404 Gift card no encontrada` | el código no existe |
| `409 La gift card #N todavía no se pagó` | está `pending_payment` |
| `409 La gift card #N está anulada` | |
| `409 La gift card #N está vencida` | |
| `409 La gift card #N no tiene saldo` | |
| `409 La gift card #N está cancelled: no se puede usar` | se descartó sin pagar |
| `400 La gift card #N solo tiene Bs X de saldo` | `amount` > saldo |
| `400 El monto de la gift card (Bs X) supera lo que queda por cobrar (Bs Y)` | `amount` > lo que falta |

La factura de esa venta lleva lo pagado con gift card en `montoGiftCard`
(no paga IVA otra vez: ya lo pagó al venderse) y el método de pago combinado
(p. ej. 35 = efectivo + gift card). El PDF muestra "(-) MONTO GIFT CARD" y
"MONTO A PAGAR". Si la gift card tiene bono, la parte de bono va como
descuento adicional y no en `montoGiftCard` (§10.1). Nada que hacer en el
front.

### 4.1 Usarla en una compra web

El cliente la aplica **después de crear la orden**, en el paso de pago web —
el detalle completo (respuesta, `nextStep`, QR ya generados) está en
[04-cart-checkout-payments.md](04-cart-checkout-payments.md) "Paso de pago web":

```
PUT /web-page/orders/:id/payment              (el token con que se creó la orden)
{ "method": "qr" | "card_online", "giftCard?": { "code": "GC-7K3P-9QXM", "amount?": 100 } }
```

- **Mismas reglas que en tienda**: una por compra, sin `amount` usa todo lo
  que alcance, repetir reemplaza, sin `giftCard` la saca, el saldo vuelve si la
  orden vence o se cancela. Sirve aunque la venta de gift cards esté apagada.
- **No paga el envío** (lo indicó el contador): cubre como máximo las
  prendas; el envío va siempre por QR o tarjeta (`400` si `amount` supera las
  prendas).
- **Si paga todo** (solo una orden sin envío), la orden queda `paid` en esa
  misma llamada (`nextStep: "done"`): sin QR ni tarjeta.
- **Solo mientras la orden esté en QR**: elegida la tarjeta, el pago queda fijo
  (`409`). Pedí el código antes de pasar a tarjeta.
- **Errores distintos a los de tienda** (el código se tipea en una página
  pública): no existe, sin pagar, anulada o descartada → todos
  `400 Código de gift card inválido`; `409 La gift card está vencida`;
  `409 La gift card no tiene saldo`; `400 La gift card solo tiene Bs X de
  saldo`. Sin el `#id` de la gift card.
- **Límite de intentos**: 10 por minuto y 60 por hora por IP → `429`.
  Es **el mismo contador** que el de la consulta (§4.2): consultar y aplicar
  suman juntos.

### 4.2 Consultar el saldo antes de comprar (nuevo 16/12)

Para que el cliente vea cuánto tiene **antes** de crear la orden (sin
gastarla ni apartar el saldo):

```
POST /web-page/gift-cards/lookup             (customer / guest)
{ "code": "GC-7K3P-9QXM" }
```

`code` acepta lo mismo que `giftCard.code` del paso de pago: el código con o
sin guiones/espacios, mayúsculas o minúsculas, el enlace de la tarjeta o su
token. Va en el body, nunca en la URL.

Respuesta (`200`):

```jsonc
{
  "valid": true,
  "code": "GC-7K3P-9QXM",   // normalizado; null si mandaron el enlace o el token
  "available": "300.00",     // lo que puede gastar hoy (con el bono incluido)
  "expiresAt": "2027-06-01T03:59:59.999Z", // null = no vence
  "typeName": "Select"
}
```

Nada más: ni `id`, ni correo, celular, comprador, consumos o factura.

Errores (los mismos del paso de pago, §4.1):

| Respuesta | Cuándo |
|---|---|
| `400 Código de gift card inválido` | no existe, sin pagar, anulada o descartada (el mismo para los cuatro) |
| `409 La gift card está vencida` | |
| `409 La gift card no tiene saldo` | |
| `429 Demasiados intentos: espera un momento y vuelve a intentarlo` | 10/min y 60/h por IP, **compartido** con `PUT /web-page/orders/:id/payment` |

Cómo mostrarlo:

- Lo que va a cubrir = `min(available, total de prendas)`: **no paga el
  envío**. Por pagar = total con envío − eso.
- Es una **estimación**: la consulta no aparta el saldo (otra compra con el
  mismo código puede gastarlo antes) y los precios pueden cambiar. El monto
  definitivo es el que devuelve el `PUT /web-page/orders/:id/payment` al
  aplicarla: mostrá ese en el paso de pago.
- No consultes en cada tecla: solo al pulsar "Consultar" (cada consulta gasta
  un intento del límite).

## 5. Anular (devolución)

```
POST /gift-cards/:id/void                                   (M, C)
{ "code": "GC-7K3P-9QXM", "note": "El cliente se arrepintió", "codigoMotivo?": 1 }
→ GiftCard (status "voided", con voidedBy/voidedAt/voidNote)
```

**`code` es obligatorio**: la gift card es al portador, así que para
devolver la plata hay que tenerla en la mano. **Escanear su QR** (o que el
cliente dicte el código) y mandarlo tal cual; si no es el de `:id` →
`403 El código no es el de la gift card #N`. El código enmascarado del
listado no sirve.

Se puede anular **solo si**: está `active`, **no venció** y **no se usó en
ninguna venta vigente**. Además, su factura tiene que poder anularse en SIAT.
`canVoid` en la respuesta ya combina todo eso: **mostrá el botón "Anular"
solo con `canVoid: true`**.

Qué hace, en este orden:
1. Anula en SIAT la factura de emisión (`codigoMotivo`, por defecto 1 =
   factura mal emitida). **Si SIAT la rechaza (fuera de plazo), no se anula
   nada**: `409 SIAT no anuló la factura N … La gift card no se anuló`.
2. Devuelve el monto **en efectivo, de la caja abierta de quien anula**
   (cualquier tienda, también una comprada en la web). Esa devolución resta
   en su cierre ("Gift cards devueltas").
3. La deja `voided`.

`note` es obligatoria (vacía → `400`). Otros errores: `409` no activa /
vencida / ya usada (`… ya se usó (Bs X): no se puede anular`), `409` sin
caja, `409 La factura N … está PENDIENTE: … espera a que SIAT valide el
paquete` (emitida en contingencia), `409 … REVERTIDA …`.

`canVoid` según la factura de emisión:

| Factura | `canVoid` |
|---|---|
| sin factura, `ANULADA`, `RECHAZADA` | ✅ (no hay nada que anular en SIAT) |
| `VALIDADA` | ✅ (se anula en SIAT; puede fallar si pasó el plazo) |
| `PENDIENTE`, `ENVIADA`, `OBSERVADA`, `REVERTIDA` | ❌ |

Pantalla sugerida: "Anular gift card" pide escanear el QR y el motivo, confirma "Devolver
Bs X en efectivo de tu caja" y deshabilita el botón mientras dura la
request (puede tardar unos segundos por SIAT).

## 6. Factura de emisión

Una gift card se factura **al cobrarse, sola** (no hay que llamar nada):
efectivo/datáfono apenas se vende; QR o tarjeta cuando llega el pago. Va
desde su sucursal, con una línea `GC-001` "GIFT CARD – FACTURA PREPAGADA",
con IVA completo. Emisor: el cajero que la vendió, o `tienda-web`.

La respuesta de la venta **no trae la factura** (se emite en paralelo): se
ve en `factura` del detalle un momento después. Si quedó en `null` porque
falló (SIAT caído sin código, datos), reintentar:

```
POST /gift-cards/:id/facturar                 (A, S, M, C — M/C solo de su sucursal)
POST /gift-cards/:id/facturar-contingencia
```

Mismo body que `POST /orders/:orderId/facturar(-contingencia)`
([07](07-branches-daily-cash-billing.md) §Facturación): catálogo SIAT y,
opcional, datos del cliente corregidos. También sirve para **reemitir** una
factura `RECHAZADA`. Con una factura en otro estado → `400 La gift card #N
ya tiene la factura …`.

La factura de emisión **no se anula** desde el panel SIAT
(`/facturacion/facturacion/anulacion` → `400 … se anula anulando la gift
card`): se anula anulando la gift card (§5), que devuelve la plata.

## 7. Web

### Configuración

```
GET /web-page/gift-cards/config               (público)
→ {
    "enabled": true,
    "validityMonths": 12,
    "types": [                      // activos de la web: los que se venden hoy y los que empiezan más adelante, en orden
      { "id": 1, "name": "Clásica", "description": null, "fixedAmount": "500.00", "minAmount": null, "maxAmount": null, "bonusAmount": "50.00", "bonusMin": null, "bonusMax": null, "soldOut": false, "saleStatus": "on_sale", "saleStartDate": null, "saleEndDate": null, "coverImageUrl": "https://..." },
      { "id": 5, "name": "Gold VIP", "description": "...", "fixedAmount": null, "minAmount": "5000.00", "maxAmount": null, "bonusAmount": null, "bonusMin": "250.00", "bonusMax": "300.00", "soldOut": false, "saleStatus": "on_sale", "saleStartDate": "2026-12-01", "saleEndDate": "2026-12-31", "coverImageUrl": null },
      { "id": 7, "name": "Año Nuevo", "description": null, "fixedAmount": "300.00", "minAmount": null, "maxAmount": null, "bonusAmount": null, "bonusMin": null, "bonusMax": null, "soldOut": false, "saleStatus": "scheduled", "saleStartDate": "2026-12-26", "saleEndDate": "2027-01-06", "coverImageUrl": "https://..." }
    ]
  }
```

`enabled: false` → ocultar la compra. `validityMonths: null` = no vence.
`minAmount` de antes ya no viene. Cada tipo: monto fijo (`fixedAmount`) o
libre (`minAmount` y `maxAmount`, que puede ser `null` = sin máximo); con
`soldOut: true` mostrarlo agotado. Bono (§10.1): `bonusAmount` fijo, o
aleatorio entre `bonusMin` y `bonusMax`; mostrarlo al elegir ("Pagás 500,
recibís 550" / "Bono sorpresa de +40 a +55"). `coverImageUrl`: la portada
del tipo, para mostrarlo al elegir.

Qué tipos vienen (§10.2; cambió el 17/12):

- `saleStatus: "on_sale"`: se puede comprar hoy. `saleEndDate` (null =
  permanente) sirve para mostrar "Disponible hasta el 31/12".
- `saleStatus: "scheduled"` (**nuevo 17/12**): activo, pero su temporada
  empieza más adelante. **Mostrarlo** con "Disponible desde el 26/12"
  (`saleStartDate`) y el botón de comprar **desactivado**: comprarlo antes de
  esa fecha → `409 La gift card "Año Nuevo" se vende desde el 26/12/2026`.
  Desde las 00:00 (Bolivia) de ese día viene `on_sale` solo.
- No vienen los apagados (`active: false`), los que ya terminaron su
  temporada ni los que no se ofrecen en la web.

### Comprar

```
POST /web-page/gift-cards                     (token customer o guest)
{
  "typeId": 2,                                 // un tipo de "types" de la config
  "amount?": 5000,                             // solo si el tipo es de monto libre
  "branchId": 3,                               // una sucursal online (GET /web-page/branches)
  "payment_type": "qr" | "card_online",
  "billing": { "ci": "...", "name": "...", "codigoTipoDocumentoIdentidad": 1, ... },
  "email?": "cliente@gmail.com",
  "phone": "70012345",                         // OBLIGATORIO (15/12): celular, para WhatsApp (§13)
  "recipientName?": "María", "senderName?": "Juan", "message?": "¡Feliz Navidad!"   // igual que en tienda (§2)
}
→ GiftCard (vista del cliente, status "pending_payment", code null)
```

- `email`: a dónde se manda el código. **Obligatorio para un invitado**; con
  cuenta, por defecto el de la cuenta.
- `phone`: **obligatorio** (`400`), mismos formatos que en tienda (§13). La
  vista del cliente lo devuelve normalizado.
- `billing.name` obligatorio; `branchId` tiene que ser una sucursal que vende
  por la web (`400` si no). La factura sale de esa sucursal.
- No pasa por ninguna caja.

### Pagar por QR

```
POST /payments/generate-qr/web-gift-card/:id   (token del comprador)
(body vacío: un `gloss` que se mande se ignora)
→ { ...datos del QR, "gloss": "GIFT CARD MONERO", "giftCardId", "qrExpiresAt" }
```

Pollear `GET /web-page/gift-cards/:id` hasta `status: "active"` (no usar
`/payments/verify/:id`, que es de órdenes). QR vencido → generar otro,
**mientras no haya pasado `paymentExpiresAt`** (§2.4). Pasado ese plazo sin
pagar, la compra quedó fallida: generar QR → `409 La gift card #N venció sin
pagarse: hay que venderla de nuevo`, y el polling empieza a dar **`404`**.
Ahí mostrar "El tiempo para pagar terminó, vuelve a comprarla" y llevarlo a
comprar de nuevo.

### Pagar con tarjeta

```
POST /payments/card/gift-card/checkout-params  (token del comprador)
{ "giftCardId": 12, "deviceFingerprintId": "...", "billing": { ...igual que el checkout de órdenes }, "cardFirst4?": "4111" }
→ campos firmados para el formulario de Cybersource (igual que /payments/card/checkout-params)
```

Al terminar, Cybersource devuelve al cliente a:

```
{FRONTEND_URL}/w/gift-cards/confirmed?giftCardId=12&paymentStatus=confirmed|rejected|review
```

**Esa página es nueva** (la de órdenes es `/w/checkout/order-confirmed`): con
`confirmed`, mostrar "¡Listo! Te enviamos el código a tu correo" y el código
con `GET /web-page/gift-cards/:id`; `rejected`, permitir reintentar;
`review`, "Recibimos tu pago, lo estamos revisando" (se cobró pero no se
aplicó: se resuelve a mano).

Plazo (§2.4): pedir `checkout-params` con la gift card vencida → `409 …
venció sin pagarse`. Un pago con un formulario **ya firmado** que llega
después del plazo igual la activa (`confirmed`). Con `rejected` después del
plazo, `GET /web-page/gift-cards/:id` da `404` y reintentar da `409`:
mostrar "El tiempo para pagar terminó, vuelve a comprarla".

### Descartar una sin pagar

```
POST /web-page/gift-cards/:id/cancel           (token del comprador; sin body)
→ GiftCard (vista del cliente, status "cancelled")
```

Para "Ya no la quiero" en una `pending_payment` (botón con `canCancel:
true`). Mismas reglas y errores que en tienda (§2.3): anula sus QR en el
banco antes; si uno ya se pagó → `409` y queda activa con ese pago. Un cobro
con tarjeta que llegue después de descartarla vuelve con
`paymentStatus=review` (se devuelve a mano). Una que venció sin pagarse no se
descarta: para el cliente ya no existe (`404`, §2.4).

### Mis gift cards

```
GET /web-page/gift-cards?page=&limit=         (paginado)
GET /web-page/gift-cards/:id
```

Las que **vencieron sin pagarse** (§2.4) son compras fallidas: no vienen en
el listado y su detalle da `404` (desde el 17/12). Las descartadas a mano sí
vienen, como `cancelled`.

Vista del cliente (sin datos del staff):

```jsonc
{
  "id": 12,
  "code": "GC-7K3P-9QXM",        // completo solo si está active; enmascarado si voided; null si pending/cancelled
  "shareUrl": "https://.../w/gift-cards/v/Xk2…",  // solo si está active (§9)
  "imageUrl": "https://.../api/web-page/gift-cards/view/Xk2…/image",  // la imagen entera; solo si está active
  "imageCoverUrl": "https://.../image?part=cover", "imageInfoUrl": "https://.../image?part=info",  // cada parte (§9)
  "imageDownloadUrl": "https://.../image?download=1",  // nuevo 16/12: botón "Descargar" (§9)
  "typeName": "Clásica",         // null si es de antes del catálogo
  "recipientName": "María", "senderName": "Juan", "message": "¡Feliz Navidad!",
  "amount": "500.00",            // lo que pagó
  "bonusAmount": "50.00",        // el bono (0.00 = sin bono, o todavía sin pagar: se sortea al pagarla)
  "bonusMin": "40.00", "bonusMax": "55.00",   // el rango del bono (fijo = iguales; null = sin bono): "+40 a +55" mientras espera el pago
  "value": "550.00",             // lo que vale: mostrar este
  "status": "active", "paymentType": "qr",
  "createdAt": "...", "activatedAt": "...", "expiresAt": "...",
  "used": "0.00", "balance": "550.00", "expired": false, "available": "550.00",
  "qrExpiresAt": null,
  "paymentExpiresAt": null,      // nuevo 17/12, solo pending_payment: hasta cuándo puede pagarla (cuenta regresiva opcional)
  "paymentExpired": null,
  "canCancel": false,            // true = pending_payment: se puede descartar
  "cancelledAt": null,
  "branch": { "id": 3, "name": "..." },
  "email": "cliente@gmail.com"
}
```

Al pagarse, el backend manda la tarjeta por correo al `email` (con la
personalización y el enlace, §9). Un invitado solo ve las de su sesión: si la
pierde, la tarjeta sigue en su correo (el enlace).

## 8. Caja

- Vender una gift card en tienda suma en la caja de quien la cobró, por su
  medio. Anularla resta en efectivo de la caja de quien anula.
- `GET /dailyCash/current` → `summary.giftCardSales` y
  `summary.giftCardRefunds` (`{ cash, card, qr, total }`), ya incluidas en
  `byMethod`, `expectedCash` y `expected`.
- Al cerrar se guardan `giftCardSalesAmount` y `giftCardRefundsAmount`
  (`null` en cajas cerradas antes). El Excel de cajas tiene las columnas
  "Gift cards vendidas" / "Gift cards devueltas".
- Lo pagado **con** una gift card en una venta no entra en la caja (ya entró
  al venderla): la caja cobra solo el resto.
- En el Excel de ventas, lo pagado con gift card tiene su fila "TOTAL GIFT
  CARD" (no se suma al medio de la venta).

Ver [07-branches-daily-cash-billing.md](07-branches-daily-cash-billing.md).

## 9. Personalización, correo, imagen y página de la tarjeta

**Personalización.** Al vender en tienda (§2) o comprar en la web (§7):
`recipientName` (para quién, máx. 60), `senderName` (de parte de quién, máx.
60) y `message` (**máx. 150** desde el 11/12: entra en el recuadro de la
tarjeta). Todo opcional; un texto de solo espacios queda vacío; más largo →
`400`. No se editan después.

**La imagen de la tarjeta.** La arma el backend (1600 × 1224, JPEG) con dos
partes de 1600 × 600 apiladas, separadas por una franja blanca de 24 px (como
en el diseño). La grilla de la información (abajo) se mide sobre su propia
parte de 1600 × 600, no sobre la imagen entera:

| Parte | Qué es |
|---|---|
| Portada (arriba) | la imagen `coverImageUrl` del tipo, tal cual |
| Información (abajo) | el fondo `backgroundImageUrl` del tipo y, encima, lo que pone el backend |

**El fondo que se sube es solo el color con sus adornos** (copos, árbol…):
sin textos, sin líneas y sin recuadros. Todo lo demás lo dibuja el backend,
en posiciones fijas sobre 1600 × 600 (pasárselas al diseñador para que los
adornos no queden debajo de los datos):

| Dato | Dónde (px) |
|---|---|
| Líneas del marco (14/12) | horizontal y 75 de x 0 a 541 (a la izquierda del nombre del tipo); a la derecha, una de acento vino (`#330012`) en y 75 de x 1041 a 1600 y otra en y 91 de x 1065 a 1600; dos verticales de arriba abajo en x 1063 y x 1076 (esta, de acento vino). Las que no son de acento van del color de las letras de su zona |
| Recuadro de la fecha (14/12) | borde en x 556–1037, y 497–561, del color de las letras de la fecha |
| Nombre del tipo ("Monero essential") | centrado en x 785, línea base y 95, hasta 440 de ancho (entre las líneas de arriba) |
| Monto ("300 Bs.") | desde x 40, línea base y 372, hasta x 690 |
| Bono ("+50") | arriba del número, sobre su final |
| "De parte de:" / "Para:" | x 40 (etiqueta) y 215 (nombre), líneas base y 420 / 462 |
| "Válido hasta:" y la fecha (o "No vence") | centrados en el recuadro de la fecha, línea base y 539 |
| QR (el enlace de la tarjeta) | cuadrado de 232 px en x 745, y 172 (fondo blanco) |
| Recuadro del mensaje | **lo dibuja el backend, siempre blanco** (14/12), haya mensaje o no: x 1104–1600, y 117–592, con 5 renglones punteados (y 199 / 276 / 353 / 432 / 509). Los adornos que el fondo tenga en su recuadro (el árbol, la estrella) se conservan, tenues en gris y **con la misma intensidad en todos los diseños** (relativa al contraste de cada uno: un árbol suave sobre crema sale igual que uno marcado sobre verde), encima del blanco: lo que difiere del color liso del recuadro (medido a la izquierda de los renglones, x 1108–1130). Solo si el diseño trae ahí un recuadro de color liso: si ese rincón no es liso o menos de la mitad del recuadro es de ese color (una foto, un degradado), no se copia nada y queda blanco limpio |
| Mensaje (letra oscura `#2F3B33`) | desde x 1135, 425 de ancho, justo arriba de cada renglón |

**Color de las letras (14/12):** el backend mide el brillo del fondo detrás
de cada texto por separado (nombre del tipo, monto + bono, "De parte de" /
"Para", la fecha) y escribe claro (`#EDE4D8`) sobre un fondo oscuro u oscuro
(`#2F3B33`) sobre uno claro; con un degradado, cada texto elige el suyo. Así sirven fondos oscuros (verde, vino, grafito)
y claros (crema) sin configurar nada. Un fondo que ya traiga las líneas o
los recuadros en esas mismas posiciones también sirve (quedan uno sobre
otro). Sin
portada o sin fondo subidos, esa parte sale lisa en verde (con el recuadro
blanco). **El código nunca se dibuja**: solo el QR.

**Tipografías (14/12).** El diseño pide Adorage, Edwardian Script ITC y
Mongolian Baiti, pero son comerciales o vienen con Windows/Office y no se
pueden usar en el servidor sin comprar licencia. Van equivalentes libres
(OFL):

| Texto | Diseño | Se usa |
|---|---|---|
| Monto y bono ("2000 Bs.", "+50") | Adorage | Playfair Display (con números normales, no "antiguos") |
| Nombre del tipo, entero ("Monero exclusive") | Edwardian Script | Pinyon Script |
| "De parte de:", "Para:", "Válido hasta:" y sus valores | Mongolian Baiti | Tinos |
| Mensaje | (sin indicar) | Noto Sans |

El monto va **sin punto de miles**, como en el diseño ("2000 Bs.", "300,50
Bs."). Si más adelante compran las originales, se cambian los archivos en
`assets/fonts` y nada más.

**Correo.** Apenas la gift card queda activa (tienda: al venderla en
efectivo/datáfono o al pagarse el QR; web: al pagarse), el backend manda a
`email` la tarjeta: dentro del correo las dos partes como dos imágenes con un
espacio entre ellas (toma el color del correo, también en modo oscuro) y
adjunta la imagen entera (con la franja blanca, para descargar o reenviar por
WhatsApp), para quién / de
parte de quién, el mensaje, el valor, el vencimiento, el código (para usarla
en la web) y el enlace a su página. Si el correo falla, la venta no se
afecta (queda en el log); se reenvía con §12. **El saludo**: con "Para"
(`recipientName`) le habla a quien la recibe ("Hola María, Juan te regaló una
Gift Card Monero…"), así sirve si el correo es el suyo o si el comprador lo
reenvía; sin "Para", al comprador ("Hola {nombre de la factura}, gracias por
tu compra…"; solo "Hola," si la factura es a "S/N", a un nombre genérico o a
una empresa). El monto sale como en la tarjeta ("Bs 550", "Bs 300,50"). En tienda conviene pedir "Para" cuando es un regalo.

**Página de la tarjeta (enlace).** Cada gift card tiene un enlace
(`shareUrl`), `{FRONTEND_URL}/w/gift-cards/v/<token>`: es lo que lleva el QR.
**Esa página es nueva en el front** (la ruta es una propuesta: si la
cambian, avisar). La página pide sus datos sin login:

```
GET /web-page/gift-cards/view/:token          (público)
→ {
    "code": "GC-7K3P-9QXM",       // completo si está active; "GC-****-9QXM" si voided
    "imageUrl": "https://.../api/web-page/gift-cards/view/Xk2…/image",              // la entera; null si no está active
    "imageCoverUrl": "https://.../api/web-page/gift-cards/view/Xk2…/image?part=cover", // la portada sola
    "imageInfoUrl": "https://.../api/web-page/gift-cards/view/Xk2…/image?part=info",   // la información sola
    "imageDownloadUrl": "https://.../api/web-page/gift-cards/view/Xk2…/image?download=1", // nuevo 16/12: la entera, para el botón "Descargar"
    "status": "active",           // active | voided
    "typeName": "Clásica",
    "value": "550.00",            // lo que vale (cobrado + bono): mostrar este
    "amount": "500.00",           // lo cobrado
    "bonusAmount": "50.00",       // el bono (0.00 = sin bono)
    "recipientName": "María", "senderName": "Juan", "message": "¡Feliz Navidad!",
    "activatedAt": "...",
    "expiresAt": "...",           // medianoche en que deja de valer (mostrar el día anterior)
    "expired": false,
    "available": "550.00",        // lo que se puede usar hoy (0 si venció o está anulada)
    "sharePreview": {             // nuevo 16/12: para las etiquetas Open Graph (§13.1); null si no está active
      "title": "Gift Card Monero de Bs 550",
      "description": "Para María, de parte de Juan · Válida hasta el 15/12/2027",
      "imageUrl": "https://.../api/web-page/gift-cards/view/Xk2…/preview",
      "imageWidth": 800, "imageHeight": 612, "imageType": "image/jpeg"
    }
  }
404 = token inexistente, o gift card sin pagar o descartada

GET /web-page/gift-cards/view/:token/image[?part=cover|info][&download=1]    (público)
→ la imagen (image/jpeg): sin part, la entera (1600 × 1224, con la franja
  blanca); part=cover / info, cada parte sola (1600 × 600).
  download=1 (nuevo 16/12): la manda como archivo para descargar
  ("gift-card-monero.jpg") en vez de mostrarla.
  400 = part inválido; 404 si no está activa. Límite de intentos por IP (429)

GET /web-page/gift-cards/view/:token/preview                    (público, nuevo 16/12)
→ la vista previa del enlace (image/jpeg, ~50 KB): la entera achicada a
  800 × 612. Solo para og:image (§13.1). 404 si no está activa. Límite por
  IP propio y más alto (120/min), porque el rastreador de WhatsApp pide
  desde pocas IP para todas las tarjetas
```

Mostrar **las dos partes** (`imageCoverUrl` arriba, `imageInfoUrl` abajo)
con un espacio entre ellas (`gap` en CSS, ~1,5 % del ancho; en la imagen
entera son 24 px sobre 1600): así el espacio toma el color de la página,
cualquiera sea. El botón **"Descargar"** es un enlace simple a
`imageDownloadUrl` (la entera, con la franja blanca: al reenviarla por
WhatsApp siempre se ve bien): baja el archivo `gift-card-monero.jpg`, también
en el celular (queda en descargas / galería). **No usar `<a download>` con
`imageUrl`**: la imagen está en el dominio de la API y, entre dominios
distintos, el navegador ignora `download` y la abre en otra pestaña.
Ejemplo: `<a href={imageDownloadUrl}>Descargar</a>` (sin `target`). No hay
PDF.
Junto a la tarjeta, el saldo disponible y el código (para usarla en la web).
El QR ya va en la imagen: no hace falta generarlo en el front.

**Dónde ve el cliente su código** (para escribirlo en el checkout web): en el
correo (escrito debajo de la imagen), en esta página y en "mis gift cards"
(compras web con cuenta). En la imagen no está, solo el QR.

**Sugerido: botón "Usar en la tienda online"** en esta página (solo si
`available > 0`), que lleve al checkout con la gift card ya cargada, p. ej.
`/checkout?giftCard=<token>`. El checkout manda ese token tal cual en
`giftCard.code` del paso de pago web (`PUT /web-page/orders/:id/payment`, doc
04): acepta el código, el enlace o el token, así que el cliente no tipea nada.
No hace falta nada más del backend.

**Compartir por WhatsApp** (lo hace el front, sin backend): un botón que
abre `https://wa.me/?text=<mensaje + shareUrl>`. **Solo en la web** ("mis
gift cards", la página de pago confirmado y la página pública): el POS ya no
recibe el enlace.

**Es al portador.** El enlace, el QR y la imagen valen lo mismo que el
código: quien los tenga puede usar el saldo. Por eso solo se le dan al
dueño. Las gift cards de antes de los enlaces no tienen enlace ni imagen
(`shareUrl` y las tres `image*Url` en null).

## 10. Tipos de gift card (catálogo)

Los tipos (300 / 500 / 1.000 / 2.000, Gold VIP…) **los configura el admin**,
no son fijos: toda venta (tienda o web) elige uno.

```
GET   /gift-card-types?active=&channel=in_store|online&onSale=   (A, S, M, C)
GET   /gift-card-types/:id                                (A, S, M, C)
POST  /gift-card-types                                    (A, S)
PATCH /gift-card-types/:id                                (A, S; solo lo que se manda)
```

Body de `POST` (en `PATCH` todo opcional; `null` borra un campo opcional):

```jsonc
{
  "name": "Clásica",              // obligatorio, máx. 60, único (sin distinguir mayúsculas) → 409 si se repite
  "description?": "...",           // máx. 300
  "fixedAmount?": 500,             // monto fijo, O BIEN:
  "minAmount?": 5000,              //   monto libre con mínimo
  "maxAmount?": null,              //   y máximo opcional (null = sin máximo)
  "bonusAmount?": 50,              // bono fijo en Bs (500 → vale 550), O BIEN:
  "bonusMin?": 40,                 //   bono aleatorio de 5 en 5: mínimo (múltiplo de 5, desde 5)
  "bonusMax?": 55,                 //   y máximo (múltiplo de 5, mayor que el mínimo); ninguno = sin bono
  "stockLimit?": 50,               // tope de cuántas se venden; null = sin tope
  "availableInStore?": true,       // por defecto true
  "availableOnline?": true,        // por defecto true
  "active?": true,                 // apagado: no se ofrece ni se vende (las vendidas siguen)
  "saleStartDate?": "2026-12-01",  // temporada de venta (§10.2): primer día, YYYY-MM-DD, Y
  "saleEndDate?": "2026-12-31",    //   último día (incluido); null las dos = permanente
  "sortOrder?": 1,                 // orden en el POS y la web (menor primero)
  "coverImageUrl?": "https://.../api/multimedia/upload/portada.webp",  // portada (§9), 1600 × 600
  "backgroundImageUrl?": "https://.../api/multimedia/upload/fondo.webp" // fondo de la información (§9), 1600 × 600
}
```

- **Monto: fijo o libre, nunca los dos** (`400`). Para pasar uno de fijo a
  libre: `{ "fixedAmount": null, "minAmount": 5000 }`.
- **No se borra un tipo**: se desactiva (`active: false`).
- **Imágenes**: se suben antes con `POST /multimedia` (A/S) y se manda la URL
  que devuelve. Tienen que ser de **1600 × 600 px** (o la misma proporción,
  ±2 %): otra medida o una URL que no sea de una subida → `400`.
- Cambiar el nombre o el monto de un tipo **no toca las ya vendidas** (cada
  gift card guarda su monto y el nombre del tipo al venderla).
- **Tope (`stockLimit`)**: cuenta las ya cobradas. Al llegar, el tipo queda
  agotado (`soldOut: true`, vender → `409`). Dos ventas a la vez sin pagar
  pueden pasarlo por poco: es una guía de oferta, no un inventario exacto.
- Respuesta de cada tipo:

```jsonc
{
  "id": 2, "name": "Clásica", "description": null,
  "fixedAmount": "500.00", "minAmount": null, "maxAmount": null,   // strings con 2 decimales
  "bonusAmount": "50.00", "bonusMin": null, "bonusMax": null,      // los tres null = sin bono
  "stockLimit": 50, "sold": 12, "remaining": 38, "soldOut": false, // remaining null = sin tope
  "availableInStore": true, "availableOnline": true, "active": true,
  "saleStartDate": "2026-12-01", "saleEndDate": "2026-12-31",      // null las dos = permanente
  "saleStatus": "on_sale",         // inactive | scheduled | on_sale | ended (§10.2)
  "sortOrder": 1, "coverImageUrl": "https://...", "backgroundImageUrl": "https://...",
  "createdAt": "...", "updatedAt": "...", "updatedBy": { "id": 1, "name": "Admin" }
}
```

- **POS**: `GET /gift-card-types?onSale=true&channel=in_store` para elegir
  (cambia el 15/12: antes era `active=true`, que ahora también traería los
  de temporada que no empezaron o ya terminaron).
  **Web**: los tipos vienen en `GET /web-page/gift-cards/config` (§7), ya
  filtrados.
- Listado de gift cards: nuevo filtro `GET /gift-cards?typeId=2`.

**Vista previa del diseño** (nuevo 11/12): ver cómo queda la tarjeta antes de
guardar el tipo. **No guarda nada.**

```
POST /gift-card-types/preview                  (A, S)
{
  "typeId?": 5,                  // toma de ese tipo lo que no se mande
  "coverImageUrl?": "https://.../api/multimedia/upload/portada.webp",   // a probar; null = lisa
  "backgroundImageUrl?": "https://.../api/multimedia/upload/fondo.webp", // a probar; null = liso
  "typeName?": "Monero essential", "amount?": 300, "bonusAmount?": 50,
  "recipientName?": "María", "senderName?": "Juan", "message?": "..."    // "" = sin ese texto
}
→ la imagen (image/jpeg, 1600 × 1224), igual a la de una tarjeta vendida
400 = imagen que no es de POST /multimedia o no mide 1600 × 600 (mismo mensaje que al guardar)
404 = typeId inexistente
```

- Lo que no se manda sale del tipo (`typeId`) o de un ejemplo: "Monero
  essential", 300 Bs. +50, De parte de "Juan Carlos", Para "María Fernanda",
  vence en un año y un mensaje de 148 caracteres (casi el máximo, para ver si
  el recuadro aguanta el peor caso). Con un tipo de bono aleatorio muestra el
  máximo del rango (el más ancho).
- El QR es un enlace de ejemplo del mismo largo que uno real (no abre nada).
- Flujo sugerido en la pantalla del tipo: subir portada/fondo con
  `POST /multimedia` → `preview` con esas URLs (y `typeId` si es un tipo ya
  creado) → mostrar la imagen (`URL.createObjectURL(blob)`) → si les gusta,
  guardar con `POST`/`PATCH /gift-card-types`. Probar varios textos (nombres
  largos, mensaje vacío) para ver que todo se lee sobre el fondo.

### 10.1 Bono

Cada tipo puede tener un **bono** que regala la tienda (desde el 11/12; el
bono por porcentaje se eliminó):

- **Fijo** (`bonusAmount`): Clásica 500 → siempre +50.
- **Aleatorio** (`bonusMin` + `bonusMax`): un valor **de 5 en 5** dentro del
  rango, cada uno con la misma chance. +40 a +55 → sale 40, 45, 50 o 55. Los
  dos múltiplos de 5, el mínimo desde 5 y el máximo mayor (`400` si no).
- **Uno solo** (`400` si vienen los dos; para cambiar, `null` en el que se
  deja). Sin ninguno, sin bono.
- **El bono se sortea al PAGARLA** (la sorpresa sale en el correo y en la
  imagen). Mientras espera el pago, la gift card trae el rango
  (`bonusMin`/`bonusMax`) y `bonusAmount: "0.00"`. La gift card guarda el
  rango del tipo al crearse: cambiar el tipo después no la afecta.

- **Se cobra lo de siempre**: el cliente paga `amount` (500), la caja recibe
  500 y la factura de la venta de la gift card sale por 500, sin el bono
  (lo indicó el contador).
- **La tarjeta vale más**: `value` = `amount` + `bonusAmount` (550). El saldo
  (`balance`, `available`) sale de `value`.
- **Al usarla, el bono es un descuento en la factura de esa venta**, en
  proporción a lo usado: una de 500 + 50 gastada en dos compras de 275 lleva
  Bs 25 de descuento en cada factura, y "Monto Gift Card" Bs 250. Lo calcula
  el backend; para el cliente y el cajero el uso no cambia (paga 275 con la
  gift card y el saldo baja 275).
- **Anularla devuelve lo cobrado** (500), nunca el bono.
- Campos nuevos en las respuestas:
  - gift card (staff, "mis gift cards", página pública): `bonusAmount`,
    `bonusMin`/`bonusMax` (el rango), `value` (lo que vale; mostrar este como
    "Gift card de Bs 550"). `amount` sigue siendo lo cobrado. El correo dice
    el `value`.
  - consumos (`GET /gift-cards/:id`): `bonusAmount` = la parte de bono de ese
    consumo.
  - ventas (`GET /orders`, `/orders/:id`, pasos de pago): `giftCardBonus` = de
    `giftCardApplied`, cuánto fue bono (la venta entera si se editó).
  - tipos (staff y `GET /web-page/gift-cards/config`): `bonusAmount`,
    `bonusMin`, `bonusMax`, para mostrar "+Bs 50 de regalo" o "bono sorpresa
    de +40 a +55" al elegirlo.
- **Excel de ventas**: la columna "Gift card" es lo cobrado de la gift card;
  el bono va en una columna nueva al final, "Bono gift card", y en la fila
  "TOTAL BONO GIFT CARD (NO ES DINERO COBRADO)".

### 10.2 Permanente o de temporada (nuevo 15/12)

Como los descuentos: un tipo se vende **siempre** (permanente) o **solo entre
dos fechas** (de temporada: "Navidad" del 1 al 31 de diciembre).

- **Permanente**: `saleStartDate` y `saleEndDate` en `null` (lo que tienen
  todos los tipos que ya existen).
- **De temporada**: las dos fechas, **días completos en Bolivia**
  (`YYYY-MM-DD`, sin hora): se vende desde las 00:00 del primer día hasta
  las 23:59 del último. Empieza y termina **sola**, sin tocar `active`.
- Las dos o ninguna, y la primera ≤ la última → si no, `400`. Con hora
  (`2026-12-01T00:00:00Z`) o un día que no existe (`2026-02-30`) → `400`.
- Pasar de temporada a permanente: `PATCH { "saleStartDate": null, "saleEndDate": null }`.
  Alargar la temporada: `PATCH { "saleEndDate": "2027-01-06" }` (la otra se
  mantiene).
- **Solo afecta a la venta.** Las gift cards ya vendidas siguen valiendo y
  vencen como siempre (`validityMonths`, §1), aunque la temporada termine.
- `active: false` sigue apagándolo a mano, con o sin temporada.

`saleStatus` dice si se vende hoy (no mira el canal ni el tope: eso son
`availableInStore`/`availableOnline` y `soldOut`):

| `saleStatus` | Qué es | Qué mostrar en el admin |
|---|---|---|
| `on_sale` | Activo y permanente, o dentro de sus fechas | "A la venta" (con fechas: "hasta el 31/12") |
| `scheduled` | De temporada, todavía no empieza | "Programado: desde el 01/12" |
| `ended` | De temporada, ya terminó | "Terminado el 31/12" |
| `inactive` | Apagado a mano (`active: false`) | "Apagado" |

Vender uno fuera de su temporada → `409`:
`La gift card "Navidad" se vende desde el 01/12/2026` /
`La gift card "Navidad" se vendió hasta el 31/12/2026`. Pasa si el POS tenía
la lista abierta justo cuando terminó: mostrar el mensaje y recargar los tipos.

Filtro `onSale` en `GET /gift-card-types`: `true` = solo los que se venden
hoy (el POS), `false` = los que no (programados, terminados y apagados).
Sin el filtro, todos (el admin).

**Una gift card web creada dentro de la temporada y sin pagar todavía** se
puede seguir pagando después de que termine (como pasa hoy si apagan el
tipo), mientras no se pase su plazo de pago (§2.4): la venta empezó a tiempo.

**En la web** (`GET /web-page/gift-cards/config`, §7) vienen también los
tipos `scheduled` (nuevo 17/12), para anunciarlos: "Disponible desde el …"
con `saleStartDate` y sin dejar comprarlos. Los `ended` e `inactive` no
vienen.

## 11. Excel de gift cards

```
GET /gift-cards/export/exel?startDate=2026-12-01&endDate=2026-12-31   (A, S, M, C)
→ archivo gift-cards.xlsx (descargar como el Excel de ventas o de cajas)
```

- **Filtros**: los mismos que el listado (`branchId`, `status`, `channel`,
  `typeId`, `validity`, `issuedById`, `voidedById`, `search`), sin paginar,
  más `startDate` / `endDate` sobre la **fecha de venta** (días de Bolivia,
  ambos incluidos; solo `startDate` = ese día; al revés → `400`).
- **Alcance**: M/C las de su sucursal; A/S todas o `?branchId=`.
- **El código sale siempre enmascarado** (`GC-****-9QXM`), también para
  A/S: el archivo se comparte y el código es al portador.
- Tres hojas:
  - **Gift cards**: una fila por gift card (tipo, canal, sucursal, quién la
    vendió, cliente de la factura, para / de, medio de pago, estado, fechas,
    válida hasta, cobrado, bono, valor, usado, saldo, disponible, saldo
    vencido, factura y anulación). Las sin pagar o descartadas van en gris y
    no suman; las anuladas suman solo lo cobrado. Al final: total cobrado,
    devuelto por anulaciones y neto.
  - **Por tipo**: el seguimiento de cada tipo: vendidas, activas, anuladas,
    sin pagar, cobrado, devuelto, neto, bono otorgado, usado, disponible y
    saldo vencido, con total.
  - **Usos**: cada uso en una venta (número de venta, su estado, sucursal,
    fecha, monto, de eso cuánto fue bono, si cuenta en el saldo). Los que no
    cuentan (reemplazados o de una venta cancelada / vencida) en gris.

## 12. Correo: reenviar y corregir

Las gift cards se entregan **solo por correo** (§9).

```
POST /gift-cards/:id/resend                   (A, S, M, C — M/C solo de su sucursal; sin body)
→ GiftCard + "sentTo": "cliente@gmail.com"
```

Reenvía la tarjeta **al mismo correo** (el cliente no la encontró, cayó en
spam…). Solo una `active` (`409` si no); sin correo guardado → `409`; si el
servidor de correo falla → `503 … vuelve a intentarlo`.

```
PATCH /gift-cards/:id/email                   (A, S)
{ "email": "correcto@gmail.com", "note": "El cajero tipeó mal el correo" }
→ GiftCard + "sentTo": "correcto@gmail.com" (null si todavía espera el pago)
```

Corrige un correo mal tipeado y le **reenvía la tarjeta al nuevo**. **Solo
ADMIN/SUPERVISOR** y con `note` obligatoria: si el personal de caja pudiera
cambiarlo, podría mandarse la tarjeta a sí mismo. Queda registrado en la
gift card: `emailUpdatedAt`, `emailUpdatedBy { id, name }`,
`emailUpdateNote` y `previousEmail` (mostrarlos en el detalle). Una
`pending_payment` se corrige sin enviar nada (le llega al pagarse); anulada
o descartada → `409`; el mismo correo → `400` (usar reenviar).

## 13. WhatsApp (15/12)

Mandar la tarjeta al WhatsApp del cliente **desde el WhatsApp de la
tienda**, sin la API de WhatsApp: el backend arma un enlace `wa.me` con el
número del cliente y el mensaje ya escrito; el front lo abre en una pestaña
nueva (WhatsApp Web o la app) y el cajero solo aprieta enviar.

```
POST /gift-cards/:id/whatsapp                 (A, S, M, C — M/C solo de su sucursal; sin body)
→ {
    "id": 7,
    "phone": "59170012345",
    "whatsappSentAt": "2026-12-15T15:10:00.000Z",
    "whatsappUrl": "https://wa.me/59170012345?text=%C2%A1Hola%20Mar%C3%ADa!..."
  }
```

- Abrir `whatsappUrl` tal cual, **sin guardarlo ni mostrarlo**: lleva el
  enlace de la tarjeta, que vale como el código (no meterlo en el estado
  global, logs, toasts ni en el historial de la página).
- ⚠️ **Bloqueador de ventanas**: un `window.open` que se llama **después**
  del `await` de la petición lo bloquean los navegadores (ya no cuenta como
  clic del usuario). Abrir la pestaña **en el clic** y después ponerle la
  URL:

  ```ts
  async function enviarPorWhatsapp(id: number) {
    const tab = window.open('', '_blank'); // en el clic: no se bloquea
    try {
      const { whatsappUrl } = await api.post(`/gift-cards/${id}/whatsapp`);
      if (tab) tab.location.href = whatsappUrl;
      else window.location.href = whatsappUrl; // si igual se bloqueó
    } catch (error) {
      tab?.close();
      mostrarError(error); // los 409 de abajo
    }
  }
  ```

  En el celular o la tablet del POS, `whatsappUrl` abre la app de WhatsApp;
  en una computadora, WhatsApp Web (o la app de escritorio si está
  instalada). El WhatsApp abierto en ese equipo tiene que ser **el de la
  tienda**.
- Sirve para gift cards de tienda **y** de la web (M/C: las de su sucursal;
  una web es de la sucursal que la factura).
- El mensaje sale así (con "Para"; sin "Para" saluda al comprador):

  ```
  ¡Hola María! 🎁
  Juan te regaló una Gift Card Monero de Bs 350.
  Válida hasta el 14/12/2027.

  Mírala y úsala aquí:
  https://…/w/gift-cards/v/<token>
  ```

- **Resguardos** (es la única vez que el personal toca el enlace):
  - va **siempre al celular guardado**: el cajero no elige el número;
  - solo con la tarjeta **activa, sin vencer y sin ningún uso** (`409` si
    no): una vez que el cliente la usó, ya la tiene;
  - queda **quién y cuándo** lo generó por última vez: `whatsappSentAt` y
    `whatsappSentBy { id, name }` en la vista (mostrarlos en el detalle).
  - sin celular (gift cards de antes del 15/12) → `409 … no tiene celular`:
    un ADMIN/SUPERVISOR lo carga con `PATCH …/phone`.
- Mostrar el botón solo con `canSendWhatsapp: true` (viene en la vista del
  personal: listado, detalle, búsqueda, venta). El endpoint vuelve a validar
  todo.

Errores:

| Respuesta | Cuándo | Qué mostrar |
|---|---|---|
| `404 Gift card #7 no encontrada` | no existe, o es de otra sucursal (M/C) | — |
| `409 … está pending_payment: solo se manda una activa` | todavía sin pagar (QR) | "Se puede mandar cuando se pague" |
| `409 … está voided / cancelled …` | anulada o descartada | — |
| `409 La gift card #7 ya venció` | vencida | — |
| `409 La gift card #7 ya se usó: el cliente ya la tiene…` | tiene algún uso en una venta vigente | Ocultar el botón |
| `409 … no tiene celular: un ADMIN/SUPERVISOR lo carga…` | de antes del 15/12 | A/S: abrir "Corregir celular" |
| `409 … es de antes de los enlaces…` | muy vieja, sin página | — |

Campos nuevos en la vista del **personal** (venta, búsqueda, listado,
detalle):

```jsonc
{
  "phone": "59170012345",            // null = de antes del 15/12
  "phoneUpdatedAt": null,            // última corrección (A/S)
  "phoneUpdatedBy": null,            // { id, name }
  "phoneUpdateNote": null,
  "previousPhone": null,
  "canSendWhatsapp": true,           // mostrar el botón
  "whatsappSentAt": "2026-12-15T15:10:00.000Z",  // última vez que se generó el enlace
  "whatsappSentBy": { "id": 11, "name": "Ana" }
}
```

"Mis gift cards" (cliente web) trae solo `phone`.

**Celular** (`phone`, obligatorio al vender en tienda y en la web). Se
acepta:

| Se escribe | Se guarda |
|---|---|
| `70012345`, `700-12-345`, `7 001 2345` | `59170012345` |
| `+591 70012345`, `59170012345` | `59170012345` |
| `+54 9 11 1234-5678` (otro país, **con "+"**) | `5491112345678` |

Un boliviano tiene que tener 8 dígitos y empezar con 6 o 7. Cualquier otra
cosa → `400`. Mostrarlo formateado (`+591 7001 2345`).

```
PATCH /gift-cards/:id/phone                   (A, S)
{ "phone": "71234567", "note": "El cajero tipeó mal el celular" }
→ GiftCard
```

Corrige el celular (o lo carga en una de antes). **Solo ADMIN/SUPERVISOR**
y con `note` obligatoria: si el personal pudiera cambiarlo, podría mandarse
la tarjeta a su propio WhatsApp. Queda `phoneUpdatedAt`,
`phoneUpdatedBy { id, name }`, `phoneUpdateNote` y `previousPhone`. Activa o
esperando el pago; anulada o descartada → `409`; el mismo celular → `400`.
No manda nada: para enviarla, usar el botón de WhatsApp.

### 13.1 Que la tarjeta se vea en el chat (vista previa, nuevo 16/12)

El mensaje de WhatsApp lleva el enlace de la página de la tarjeta
(`/w/gift-cards/v/<token>`). Si esa página tiene las **etiquetas Open
Graph**, WhatsApp muestra la **imagen de la tarjeta en el chat**, con el
título y la descripción, sin que el cliente abra nada. Sin ellas, se ve solo
el texto con el enlace. Lo mismo vale cuando el cliente comparte su enlace
(Facebook, Telegram, iMessage… leen las mismas etiquetas).

**Lo hace el front**, en la página `/w/gift-cards/v/:token`, con lo que trae
`sharePreview` de `GET /web-page/gift-cards/view/:token` (§9):

```html
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Monero" />
<meta property="og:title" content="{sharePreview.title}" />
<meta property="og:description" content="{sharePreview.description}" />
<meta property="og:image" content="{sharePreview.imageUrl}" />
<meta property="og:image:secure_url" content="{sharePreview.imageUrl}" />
<meta property="og:image:type" content="{sharePreview.imageType}" />
<meta property="og:image:width" content="{sharePreview.imageWidth}" />
<meta property="og:image:height" content="{sharePreview.imageHeight}" />
<meta property="og:url" content="{la URL de esta página}" />
<meta name="twitter:card" content="summary_large_image" />
<!-- la página vale como el código: que los buscadores no la indexen -->
<meta name="robots" content="noindex, nofollow" />
```

- ⚠️ **Las etiquetas tienen que venir en el HTML que manda el servidor.**
  WhatsApp **no ejecuta JavaScript**: si se ponen desde el navegador
  (`useEffect`, `document.head…`), no las ve. En Next.js: `generateMetadata`
  (App Router) o `getServerSideProps` + `<Head>` (Pages Router), pidiendo
  `GET /web-page/gift-cards/view/:token` **en el servidor**.
- **Sin `sharePreview`** (404, anulada, o una de antes de los enlaces): no
  poner `og:image`; un título genérico ("Gift Card Monero") alcanza.
- La imagen no se pide desde el navegador del cliente: solo la lee
  WhatsApp. Para mostrar la tarjeta en la página siguen siendo
  `imageCoverUrl` / `imageInfoUrl`.
- WhatsApp **guarda la vista previa** de cada enlace un tiempo: si se prueba
  un enlace antes de poner las etiquetas, puede seguir viéndose sin imagen.
  Para probar, usar una gift card nueva o el depurador de Meta
  (developers.facebook.com/tools/debug, "Volver a extraer").
- `og:url` y el enlace del mensaje tienen que ser el mismo, sin
  redirecciones a otra ruta (WhatsApp puede no seguirlas).

### Qué hacer en cada pantalla

- **Página de la tarjeta** (`/w/gift-cards/v/:token`): las etiquetas Open
  Graph de §13.1, armadas en el servidor.
- **POS, vender** (`POST /gift-cards`): campo **Celular obligatorio**,
  pedido dos veces (que coincidan), con prefijo `+591` fijo a la vista y
  8 dígitos; opción "otro país" que deje escribir el `+` y el código.
  Después de vender en efectivo/datáfono, si `canSendWhatsapp`, ofrecer
  "Enviar por WhatsApp" además del correo.
- **POS, venta por QR**: el botón aparece cuando la gift card queda `active`
  (al hacer polling de `GET /gift-cards/:id` ya trae `canSendWhatsapp`).
- **Detalle / listado** (POS y admin): botón "Enviar por WhatsApp" con
  `canSendWhatsapp`; mostrar `phone` formateado y "Enviada por WhatsApp por
  {whatsappSentBy.name} el {whatsappSentAt}".
- **Admin (A/S)**: "Corregir celular" (celular + nota obligatoria) y el
  historial (`previousPhone`, `phoneUpdatedBy`, `phoneUpdatedAt`,
  `phoneUpdateNote`), igual que el correo (§12).
- **Web, comprar** (`POST /web-page/gift-cards`): campo **Celular
  obligatorio**, mismos formatos.
- **Página de la tarjeta / "mis gift cards"** (el cliente): el cliente puede
  seguir compartiéndola él mismo con un botón "Compartir por WhatsApp" que
  arme el front con `https://wa.me/?text=` + su `shareUrl` (sin número: él
  elige el contacto). Es suya, así que ahí no hay resguardos.

