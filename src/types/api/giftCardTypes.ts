// Tipos de gift card: el catalogo que arma el admin (doc 18 §10).
//
// El monto ya no se escribe al vender: toda venta elige un tipo, y el tipo
// decide cuanto vale (fijo) o entre cuanto y cuanto (libre).

export interface GiftCardType {
  id: number
  name: string
  description: string | null

  // Monto FIJO o LIBRE, nunca los dos. Con `fixedAmount` la venta no manda
  // monto; con `minAmount` lo manda y tiene que entrar en el rango
  // (`maxAmount` null = sin tope)
  fixedAmount: string | null
  minAmount: string | null
  maxAmount: string | null

  // Bono de regalo: `bonusAmount` fijo, O BIEN un rango que se sortea cuando
  // la gift card se paga (de 5 en 5). Los tres en null = sin bono
  bonusAmount: string | null
  bonusMin: string | null
  bonusMax: string | null

  // Cuantas se pueden vender. `remaining` null = sin tope. `soldOut` lo
  // calcula el back: vender una agotada da 409
  stockLimit: number | null
  sold: number
  remaining: number | null
  soldOut: boolean

  availableInStore: boolean
  availableOnline: boolean

  // Un tipo no se borra: se apaga. Las ya vendidas siguen valiendo
  active: boolean
  sortOrder: number | null

  // Permanente (las dos en null) o de temporada: se vende solo entre esos
  // dos dias completos en Bolivia (YYYY-MM-DD). Empieza y termina SOLO, sin
  // tocar `active` (doc 18 §10.2)
  saleStartDate: string | null
  saleEndDate: string | null

  // Si se vende hoy. No mira el canal ni el tope: eso son availableInStore /
  // availableOnline y soldOut
  saleStatus: 'on_sale' | 'scheduled' | 'ended' | 'inactive'

  // Las dos imagenes de la tarjeta, de 1600 x 600 cada una: la portada y el
  // fondo del recuadro con los datos
  coverImageUrl: string | null
  backgroundImageUrl: string | null

  createdAt: string
  updatedAt: string | null
  updatedBy: { id: number; name: string } | null
}

export interface GiftCardTypeListParams {
  active?: boolean
  channel?: 'in_store' | 'online'

  // Los que se venden HOY. Es lo que tiene que pedir el POS: con `active`
  // solo, apareceran tambien los programados y los que ya terminaron
  onSale?: boolean
}

// En el PATCH todo es opcional y `null` borra un campo
export interface GiftCardTypeRequest {
  name?: string
  description?: string | null
  fixedAmount?: number | null
  minAmount?: number | null
  maxAmount?: number | null
  bonusAmount?: number | null
  bonusMin?: number | null
  bonusMax?: number | null
  stockLimit?: number | null
  availableInStore?: boolean
  availableOnline?: boolean
  active?: boolean
  sortOrder?: number | null

  // Las dos o ninguna, y la primera <= la ultima (si no, 400). Mandar las dos
  // en null lo vuelve permanente
  saleStartDate?: string | null
  saleEndDate?: string | null

  coverImageUrl?: string | null
  backgroundImageUrl?: string | null
}

// Vista previa del diseno: devuelve la imagen de la tarjeta con datos de
// ejemplo, sin guardar nada
export interface GiftCardTypePreviewRequest {
  typeId?: number
  coverImageUrl?: string | null
  backgroundImageUrl?: string | null
  typeName?: string
  amount?: number
  bonusAmount?: number
  recipientName?: string
  senderName?: string
  message?: string
}
