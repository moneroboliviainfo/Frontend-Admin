// Gift cards: valor prepagado al portador. Se venden en tienda y en la web, y
// se usan en tienda como parte del pago de una venta (doc 18).
//
// Lo que se puede gastar AHORA es `available`, no `balance`: una vencida
// conserva saldo pero ya no vale. El back nunca guarda el saldo, lo calcula.

export type GiftCardStatus = 'pending_payment' | 'active' | 'voided' | 'cancelled'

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

  // Solo mientras espera el pago
  qrExpiresAt?: string | null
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
  amount: number
  payment_type: 'cash' | 'card' | 'qr'
  billing: {
    ci: string
    name: string
    codigoTipoDocumentoIdentidad: number
    email?: string
    phone?: string
    complemento?: string
  }
}

export interface GiftCardListParams {
  page?: number
  limit?: number

  // El numero ("12" o "#12") o los ULTIMOS 4 del codigo ("9QXM"). El codigo
  // completo se busca con lookup
  search?: string
  branchId?: number
  status?: GiftCardStatus

  // Solo entre las activas
  validity?: 'valid' | 'expired'
  channel?: 'in_store' | 'online'
  issuedById?: number
  voidedById?: number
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
