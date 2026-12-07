# Gift cards

Una gift card es un **valor prepagado al portador**: quien tiene el código
puede gastar su saldo. Se **vende** en tienda (POS) y en la web; se **usa**
solo en tienda, en cualquier sucursal, como parte del pago de una venta.

> La **venta** está **apagada** hasta que un ADMIN/SUPERVISOR la encienda en
> `PATCH /settings` (§1). Apagada, vender una gift card (tienda o web),
> generar su QR o pagarla con tarjeta da `409 La venta de gift cards está
> desactivada`. **Usar** las ya pagadas nunca se apaga: el cliente pagó por
> ellas.

Resumen de endpoints:

| Endpoint | Roles | Para qué |
|---|---|---|
| `GET /settings` / `PATCH /settings` | A, S, M, C / A, S | configuración (§1) |
| `POST /gift-cards` | M, C | vender en tienda (§2) |
| `POST /payments/generate-qr/gift-card/:id` | M, C | QR de una vendida en tienda por QR (§2.2) |
| `POST /gift-cards/lookup` | A, S, M, C | buscar por código: saldo y estado (§3) |
| `GET /gift-cards` | A, S, M, C | listado (§3) |
| `GET /gift-cards/:id` | A, S, M, C | detalle con sus consumos (§3) |
| `PUT /orders/:id/payment` (`giftCard`) | M, C | pagar una venta con gift card (§4) |
| `POST /gift-cards/:id/cancel` | M, C | descartar una vendida por QR que no se va a pagar (§2.3) |
| `POST /gift-cards/:id/void` | M, C | anular y devolver la plata (§5) |
| `POST /gift-cards/:id/facturar(-contingencia)` | A, S, M, C | reintentar la factura de emisión (§6) |
| `GET /web-page/gift-cards/config` | público | si se venden y el monto mínimo (§7) |
| `POST /web-page/gift-cards` | customer / guest | comprar en la web (§7) |
| `GET /web-page/gift-cards` / `GET /web-page/gift-cards/:id` | customer / guest | "mis gift cards" (§7) |
| `POST /payments/generate-qr/web-gift-card/:id` | customer / guest | QR de una comprada en la web (§7) |
| `POST /payments/card/gift-card/checkout-params` | customer / guest | pagar con tarjeta en la web (§7) |
| `POST /web-page/gift-cards/:id/cancel` | customer / guest | descartar una suya sin pagar (§7) |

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
- **Saldo**: nunca se guarda, se calcula. `amount` = monto original;
  `used` = lo aplicado en ventas **vigentes**; `balance` = `amount − used`;
  `available` = lo que se puede gastar **ahora** (el saldo si está activa y
  sin vencer, si no `0`); `expiredBalance` = saldo que quedó sin usar al
  vencer. Si se cancela o vence la venta que la usó, el saldo vuelve solo.
- **Canal** (`channel`): `in_store` (vendida en el POS) o `online` (comprada
  en la web).
- **Montos**: strings con 2 decimales (`"300.00"`), como el resto de la API.

### Quién ve el código completo

El código es el valor de la tarjeta. El backend lo manda **completo** solo a:
ADMIN/SUPERVISOR, el cajero que la vendió, quien lo acaba de tipear
(`lookup`) y el cliente que la compró (web). Al resto le llega
**enmascarado** (`GC-****-9QXM`). Cada respuesta trae `code` (lo que te toca
ver) y `maskedCode` (siempre enmascarado): mostrá `code` tal cual, no
intentes desenmascarar nada. Ambos son `null` en una `pending_payment` o
`cancelled` (nunca se pagó: el código no vale nada).

## 1. Configuración (`/settings`)

Campos nuevos en `GET /settings` y `PATCH /settings` (este último solo
ADMIN/SUPERVISOR):

| Campo | Tipo | Por defecto | Qué es |
|---|---|---|---|
| `giftCardsEnabled` | boolean | `false` | interruptor de la **venta**. Apagado: vender (tienda o web), generar el QR de una que espera el pago y pagarla con tarjeta dan `409`. Las ya pagadas **se siguen usando** |
| `giftCardValidityMonths` | entero 1–120 o `null` | `12` | vigencia desde que se cobra; `null` = no vence. Solo afecta a las que se cobren desde ahora |
| `giftCardMinAmount` | número (2 decimales) | `300` | monto mínimo de venta (Bs); no hay máximo |
| `giftCardCodigoProductoSin` | entero o `null` | `null` | código de producto SIN de la factura de emisión (lo define el contador) |
| `giftCardUnidadMedida` | entero o `null` | `null` | unidad de medida SIAT de esa línea (lo define el contador) |

**Sin los dos códigos SIAT no se puede vender** (`409 … no tienen configurado
el código de producto SIN y la unidad de medida`), aunque esté encendido:
la venta se factura sola (§6) y no se podría. En la pantalla de
configuración, mandar `null` en `giftCardValidityMonths` = "no vence".

## 2. Vender en tienda

```
POST /gift-cards                                            (M, C)
{
  "amount": 300,
  "payment_type": "cash" | "card" | "qr",
  "billing": { "ci": "1234567", "name": "Juan Pérez", "codigoTipoDocumentoIdentidad": 1, "email?": "...", "phone?": "...", "complemento?": "..." }
}
```

- Entra en **la caja abierta de quien vende** (sin caja → `409 No tienes una
  caja abierta: ábrela para vender una gift card`).
- `billing.name` es **obligatorio** (`400`): la factura de emisión se emite
  sola y sin nombre no saldría.
- `amount` ≥ `giftCardMinAmount` (`400 El monto mínimo de una gift card es Bs 300.00`).
- `card` = datáfono. La tarjeta online no se usa en tienda.

### 2.1 Efectivo o datáfono

Queda `active` en el acto y la plata entra en la caja. La respuesta trae el
**código completo** (es el cajero que la vendió): imprimirlo o mostrarlo
para entregárselo al cliente. La factura se emite sola después (§6).

### 2.2 QR

Queda `pending_payment`, sin código. Después:

```
POST /payments/generate-qr/gift-card/:id                    (M, C — de su sucursal)
{ "gloss?": "GIFT CARD 12 MONERO" }
→ { ...datos del QR de BNB, "gloss", "giftCardId": 12, "qrExpiresAt": "..." }
```

- El pago entra en la caja de **quien genera el QR**, que tiene que estar
  abierta. Mientras ese QR esté vivo, esa caja **no se puede cerrar** a mano
  (`409 No se puede cerrar la caja: hay QR de gift cards sin pagar #12 …`).
- Generar otro QR anula los anteriores en el banco.
- Para saber si se pagó: **pollear `GET /gift-cards/:id`** hasta
  `status: "active"`. Ahí viene el código completo (si sos quien la vendió).
- `paymentExpired: true` = el último QR venció: generar otro.
- Un pago que llega tarde **igual la activa** (una gift card no aparta stock).
- Errores: `404` (no existe o es de otra sucursal), `409` si ya no espera el
  pago (`… ya está pagada`, `… se descartó sin pagar` o `… ya se pagó y está
  anulada`), `409 … no se paga por QR`,
  `409 La venta de gift cards está desactivada`, `409` sin caja.

### 2.3 Descartar una que no se va a pagar

Si el cliente se va sin pagar el QR, **descartarla** (si no, queda
`pending_payment` para siempre y su QR vivo traba el cierre de la caja):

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

## 3. Consultar

### Por código

```
POST /gift-cards/lookup                                     (A, S, M, C)
{ "code": "gc-7k3p-9qxm" }
→ GiftCard   (con el código completo: ya lo tenés)
```

El código va en el **body**, nunca en la URL (quedaría en logs e historial).
Busca en **todas las sucursales**. Código inexistente o con formato inválido
→ `404 Gift card no encontrada`. Úsalo antes de cobrar con ella (mostrar
`available`) o de anularla.

### Listado

```
GET /gift-cards?page=&limit=&search=&branchId=&status=&validity=&channel=&issuedById=&voidedById=
```

- MANAGER/CASHIER ven las de **su** sucursal (`branchId` se ignora);
  ADMIN/SUPERVISOR todas o las de `?branchId=`.
- `search`: el número (`12` o `#12`) o los **últimos 4** caracteres del
  código (`9QXM`). Otro texto → lista vacía. El código completo se busca con
  `lookup`.
- `status`: `pending_payment` | `active` | `voided` | `cancelled`.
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
  "code": "GC-7K3P-9QXM",          // o "GC-****-9QXM" según quién mira; null si pending_payment/cancelled
  "maskedCode": "GC-****-9QXM",    // null si pending_payment/cancelled
  "amount": "300.00",
  "status": "active",              // pending_payment | active | voided | cancelled
  "channel": "in_store",           // in_store | online
  "paymentType": "cash",           // cash | card | qr (tienda) — qr | card_online (web)
  "createdAt": "...",
  "activatedAt": "...",            // cuándo se cobró (null si pending_payment)
  "expiresAt": "2027-11-26T04:00:00.000Z", // medianoche de Bolivia en que deja de valer
                                   // (cobrada el 25/11/2026 con 12 meses → vale todo el 25/11/2027:
                                   // mostrar "vence el 25/11/2027"). null = no vence
  "used": "120.00",
  "balance": "180.00",
  "expired": false,
  "available": "180.00",
  "expiredBalance": "0.00",
  "canVoid": false,                // ver §5
  "qrExpiresAt": null,             // solo pending_payment: hasta cuándo vale el último QR
  "paymentExpired": null,          // solo pending_payment: true = generar otro QR
  "branch": { "id": 2, "name": "Monero Centro" },   // la que la vendió / la elegida en la web
  "billing": { "id": 5, "ci": "1234567", "name": "Juan Pérez", "complemento": null },
  "issuedBy": { "id": 7, "name": "Ana" },           // null en la web
  "voidedBy": null,
  "voidedAt": null,
  "voidNote": null,
  "canCancel": false,              // true solo si pending_payment: se puede descartar (§2.3)
  "cancelledAt": null,             // descartada sin pagar
  "cancelledBy": null,             // { id, name } del cajero; null si la descartó el cliente web
  "factura": {                     // factura de emisión actual; null si todavía no hay
    "id": 900, "numeroFactura": 321, "cuf": "...", "estado": "VALIDADA",
    "codigoEmision": "...", "fechaEmision": "..."
  },
  "redemptions": [                 // solo en el detalle y la anulación
    {
      "id": 3, "amount": "120.00", "createdAt": "...",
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
  "giftCard": { "code": "GC-7K3P-9QXM", "amount?": 300 }
}
```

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
"MONTO A PAGAR". Nada que hacer en el front.

## 5. Anular (devolución)

```
POST /gift-cards/:id/void                                   (M, C)
{ "code": "GC-7K3P-9QXM", "note": "El cliente se arrepintió", "codigoMotivo?": 1 }
→ GiftCard (status "voided", con voidedBy/voidedAt/voidNote)
```

**`code` es obligatorio**: la gift card es al portador, así que para
devolver la plata hay que tenerla en la mano. Pedirle al cliente el código
(se acepta como se tipea) y mandarlo; si no es el de `:id` →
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

Pantalla sugerida: "Anular gift card" pide el código y el motivo, confirma "Devolver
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
→ { "enabled": true, "minAmount": "300.00", "validityMonths": 12 }
```

`enabled: false` → ocultar la compra. `validityMonths: null` = no vence.

### Comprar

```
POST /web-page/gift-cards                     (token customer o guest)
{
  "amount": 500,
  "branchId": 3,                               // una sucursal online (GET /web-page/branches)
  "payment_type": "qr" | "card_online",
  "billing": { "ci": "...", "name": "...", "codigoTipoDocumentoIdentidad": 1, ... },
  "email?": "cliente@gmail.com"
}
→ GiftCard (vista del cliente, status "pending_payment", code null)
```

- `email`: a dónde se manda el código. **Obligatorio para un invitado**; con
  cuenta, por defecto el de la cuenta.
- `billing.name` obligatorio; `branchId` tiene que ser una sucursal que vende
  por la web (`400` si no). La factura sale de esa sucursal.
- No pasa por ninguna caja.

### Pagar por QR

```
POST /payments/generate-qr/web-gift-card/:id   (token del comprador)
{ "gloss?": "..." }
→ { ...datos del QR, "giftCardId", "qrExpiresAt" }
```

Pollear `GET /web-page/gift-cards/:id` hasta `status: "active"` (no usar
`/payments/verify/:id`, que es de órdenes). QR vencido → generar otro.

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

### Descartar una sin pagar

```
POST /web-page/gift-cards/:id/cancel           (token del comprador; sin body)
→ GiftCard (vista del cliente, status "cancelled")
```

Para "Ya no la quiero" en una `pending_payment` (botón con `canCancel:
true`). Mismas reglas y errores que en tienda (§2.3): anula sus QR en el
banco antes; si uno ya se pagó → `409` y queda activa con ese pago. Un cobro
con tarjeta que llegue después de descartarla vuelve con
`paymentStatus=review` (se devuelve a mano).

### Mis gift cards

```
GET /web-page/gift-cards?page=&limit=         (paginado)
GET /web-page/gift-cards/:id
```

Vista del cliente (sin datos del staff):

```jsonc
{
  "id": 12,
  "code": "GC-7K3P-9QXM",        // completo solo si está active; enmascarado si voided; null si pending/cancelled
  "amount": "500.00", "status": "active", "paymentType": "qr",
  "createdAt": "...", "activatedAt": "...", "expiresAt": "...",
  "used": "0.00", "balance": "500.00", "expired": false, "available": "500.00",
  "qrExpiresAt": null, "paymentExpired": null,
  "canCancel": false,            // true = pending_payment: se puede descartar
  "cancelledAt": null,
  "branch": { "id": 3, "name": "..." },
  "email": "cliente@gmail.com"
}
```

Al pagarse, el backend manda el código por correo al `email`. Un invitado
solo ve las de su sesión.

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
