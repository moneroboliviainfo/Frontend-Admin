// Gift cards: valor prepagado al portador. Se venden en tienda y en la web, y
// se usan en tienda como parte del pago de una venta (doc 18).
//
// Lo que se puede gastar AHORA es `available`, no `balance`: una vencida
// conserva saldo pero ya no vale. El back nunca guarda el saldo, lo calcula.

export type GiftCardStatus = 'pending_payment' | 'active' | 'voided' | 'cancelled'

// Para el filtro del listado hay un valor más: `payment_expired` = las que
// vencieron sin pagarse (doc 18 §2.4, 17/12). Sin filtro el back NO las lista
// y `pending_payment` son solo las que todavía se pueden pagar. En las
// respuestas no existe: siguen `pending_payment` con `paymentExpired: true`
export type GiftCardStatusFilter = GiftCardStatus | 'payment_expired'

import type { OrderFactura } from './sales'

export interface GiftCardRedemption {
  id: number
  amount: string
  createdAt: string

  // Con fecha = ese consumo se reemplazo (cambio la forma de pago de la venta
  // o se cancelo la edicion): no descuenta saldo
  voidedAt: string | null

  // Si sigue descontando saldo. false = se reemplazo (`voidedAt`) o la venta
  // se cancelo o vencio, aunque el consumo figure
  counted?: boolean

  order: {

    // `id` = la version donde se cobro (sirve para abrir su detalle);
    // `saleId` = el NUMERO de la venta y `saleStatus` = el estado de la venta
    // entera: esos dos son los que se muestran
    id: number
    saleId?: number
    status: string
    saleStatus?: string
    branch?: { id: number; name: string }
  }
}

export interface GiftCard {
  id: number

  // null mientras no se pago y en las descartadas: todavia no vale nada
  code: string | null
  maskedCode: string | null
  amount: string
  status: GiftCardStatus
  channel: 'in_store' | 'online'
  paymentType: 'cash' | 'card' | 'qr' | 'card_online' | null
  createdAt: string
  activatedAt: string | null

  // Medianoche de Bolivia en que deja de valer: para mostrar "vence el ..."
  // hay que restarle un instante. null = no vence
  expiresAt: string | null

  used: string
  balance: string
  expired: boolean

  // Lo que se puede gastar ahora (0 si no esta activa o vencio)
  available: string
  expiredBalance: string

  canVoid: boolean
  canCancel: boolean

  // Solo mientras espera el pago. `qrExpiresAt` = hasta cuándo vale el último
  // QR; `paymentExpiresAt` = hasta cuándo se puede pagar (25 min desde que se
  // creó o desde el último QR, lo que sea más tarde). `paymentExpired: true` =
  // se pasó ese plazo: ya NO se puede pagar ni generar otro QR (409), hay que
  // venderla de nuevo (doc 18 §2.4, 17/12). Un pago ya en camino la activa igual
  qrExpiresAt?: string | null
  paymentExpiresAt?: string | null
  paymentExpired?: boolean | null

  branch?: { id: number; name: string }
  billing?: { id: number; ci: string; name: string; complemento: string | null }
  issuedBy?: { id: number; name: string } | null
  voidedBy?: { id: number; name: string } | null
  voidedAt?: string | null
  voidNote?: string | null
  cancelledAt?: string | null
  cancelledBy?: { id: number; name: string } | null

  // La factura de emision COMPLETA (detalles incluidos), igual que la de una
  // venta: se imprime con los mismos impresores. Solo viene en el detalle por
  // id; en el listado puede venir resumida
  // El tipo con el que se vendio y el regalo
  type?: { id: number; name: string } | null
  recipientName?: string | null
  senderName?: string | null
  message?: string | null

  // A donde se mando la tarjeta, y el rastro de una correccion de correo
  // (solo ADMIN/SUPERVISOR pueden corregirlo, con nota)
  email?: string | null
  previousEmail?: string | null
  emailUpdatedAt?: string | null
  emailUpdatedBy?: { id: number; name: string } | null
  emailUpdateNote?: string | null

  // El celular y su rastro, igual que el correo. `null` en las vendidas
  // antes del 15/12/2026: esas no se pueden mandar por WhatsApp hasta que un
  // ADMIN/SUPERVISOR les cargue uno
  phone?: string | null
  previousPhone?: string | null
  phoneUpdatedAt?: string | null
  phoneUpdatedBy?: { id: number; name: string } | null
  phoneUpdateNote?: string | null

  // Si se puede mandar por WhatsApp: lo calcula el back (activa, sin vencer,
  // sin usar y con celular). Y quien la mando la ultima vez
  canSendWhatsapp?: boolean
  whatsappSentAt?: string | null
  whatsappSentBy?: { id: number; name: string } | null

  // El bono de regalo: `value` = amount + bonusAmount, y el saldo sale de ahi.
  // Mientras espera el pago de un bono sorpresa, `bonusAmount` es "0.00" y el
  // rango viene en bonusMin/bonusMax
  bonusAmount?: string | null
  bonusMin?: string | null
  bonusMax?: string | null
  value?: string | null

  factura?: OrderFactura | null
  redemptions?: GiftCardRedemption[]
}

// El codigo va en el BODY, nunca en la URL: quedaria en logs e historial
export interface GiftCardLookupRequest {
  code: string
}

// Vender en tienda. `billing.name` es obligatorio: la factura de emision se
// emite sola y sin nombre no saldria
export interface CreateGiftCardRequest {

  // El tipo del catalogo decide cuanto vale: es obligatorio desde el 09/12/2026
  typeId: number

  // Solo en un tipo de monto libre. En uno de monto fijo NO se manda
  amount?: number

  payment_type: 'cash' | 'card' | 'qr'
  billing: {
    ci: string
    name: string
    codigoTipoDocumentoIdentidad: number
    email?: string
    phone?: string
    complemento?: string
  }

  // OBLIGATORIO: la tarjeta se entrega SOLO por correo, no hay nada que
  // imprimir ni dictar. Si se tipea mal le llega a otra persona y solo
  // ADMIN/SUPERVISOR pueden corregirlo
  email: string

  // OBLIGATORIO desde el 15/12/2026 (400 sin el): el celular al que se le
  // manda la tarjeta por WhatsApp (doc 18 §13). Un boliviano son 8 digitos
  // que empiezan con 6 o 7; otro pais va con "+"
  phone: string

  // El regalo: para quien es, de parte de quien y el mensaje que se dibuja en
  // la tarjeta (60 / 60 / 150 caracteres)
  recipientName?: string
  senderName?: string
  message?: string
}

export interface GiftCardListParams {
  page?: number
  limit?: number

  // El numero ("12" o "#12") o los ULTIMOS 4 del codigo ("9QXM"). El codigo
  // completo se busca con lookup
  search?: string
  branchId?: number
  status?: GiftCardStatusFilter

  // Solo entre las activas
  validity?: 'valid' | 'expired'
  channel?: 'in_store' | 'online'
  issuedById?: number
  voidedById?: number

  // El tipo del catalogo con el que se vendio (doc 18 §10)
  typeId?: number
}

// El Excel acepta los mismos filtros del listado mas el rango de fechas, que
// se aplica sobre la FECHA DE VENTA
export interface GiftCardExportParams extends GiftCardListParams {
  startDate?: string
  endDate?: string
}

export interface GiftCardListResponse {
  data: GiftCard[]
  meta: { total: number; page: number; lastPage: number; limit: number }
}

// Anular y devolver la plata. El codigo es OBLIGATORIO: la gift card es al
// portador, asi que para devolver hay que tenerla en la mano
export interface VoidGiftCardRequest {
  code: string
  note: string
  codigoMotivo?: number
}
