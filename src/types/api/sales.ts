export interface CartItem {
  variantId: number
  quantity: number
}

export interface CartRequest {
  items: CartItem[]
  token?: string

  // La sucursal donde se vende. Con ella, cada producto trae su `discount`
  // solo si esta vigente en la tienda fisica de ESA sucursal; sin ella viene
  // el descuento que aplique en cualquiera, y el carrito muestra un precio
  // que despues el reprice no cobra (doc del back, 06/11/2026)
  branchId?: number
}

export interface CartResponse {
  cart: CartItem[]
  token: string
}

export interface RepriceItem {
  variantId: number
  quantity: number
  unit_price: number
  discountValue: number
  totalPrice: string
}

export interface RepriceResponse {
  items: RepriceItem[]

  // total = lo que se FACTURA; amountDue = lo que se COBRA en caja.
  // Sin pedido cobrado son iguales: usar siempre amountDue para cobrar.
  total: string
  advanceApplied?: string
  amountDue?: string
}

// Lo que se cobro en la venta ORIGINAL, por producto. Editar es corregir un
// error de registro, no volver a vender: esas unidades conservan su precio y
// su descuento aunque hoy sean otros.
export interface KeptPrice {
  productId: number
  productName: string
  unitPrice: number
  discountValue: number

  // Unidades que tenia ese producto en la venta original
  quantity: number

  // De esas, las que TODAVIA entrarian al precio original. Sirve para avisar
  // "quedan N u. al precio viejo": pasadas esas, se cobra el precio de hoy
  remaining: number
}

// POST /orders/:id/edit-reprice — la vista previa de una venta en edicion.
// Es `reprice` + los precios conservados + cuanto hay que cobrar.
//
// Desde el 01/12/2026 una correccion NUNCA puede valer menos que la venta que
// se edita, y si vale mas se cobra la diferencia: por eso trae el minimo y
// cuanto falta cobrar
export interface EditRepriceResponse extends RepriceResponse {
  keptPrices?: KeptPrice[]

  // Total de la venta corregida (con el envio que el cliente ya pago)
  orderTotal?: string
  shipmentPrice?: string

  // Lo ya pagado en la version anterior: no se devuelve
  editCredit?: string

  // Por debajo de esto el PATCH responde 400
  minimumTotal?: string

  // true = el PATCH lo rechazaria. Aca NO es error: se avisa mientras se arma
  // el carrito y se deshabilita Guardar
  belowMinimum?: boolean

  // La diferencia a cobrar ("0.00" si no hay)
  amountDue?: string

  // Venta web que queda mas cara: el PATCH daria 409 (todavia no se cobra)
  differenceBlocked?: boolean
}

// La respuesta del PATCH: la replica, mas que hacer con ella
export interface EditOrderResponse extends Order {
  amountDue?: string

  // 'done'    -> la edicion ya quedo aplicada
  // 'payment' -> la replica quedo pendiente: hay que cobrarle la diferencia
  nextStep?: 'done' | 'payment'
}

// PUT /orders/:id/payment — el reparto del cobro. Una parte por medio
export interface OrderPaymentRequest {
  payments: { method: 'cash' | 'card' | 'qr'; amount: number }[]
  giftCard?: { code: string; amount?: number }
}

export interface OrderPaymentResponse extends Order {

  // 'confirm' -> se cobra en el momento y se confirma
  // 'qr'      -> hay una parte por QR: generar el QR y esperar al banco
  nextStep?: 'confirm' | 'qr'
}

export interface RepriceError {
  message: string
  error: string
  statusCode: number
}

export interface OrderItemSize {
  id: number
  name: string
  createdAt: string
}

export interface OrderItemColor {
  id: number
  name: string
  code: string
  createdAt: string
}

export interface OrderItemProduct {
  id: number
  name: string
  description: string
  price: string
  enabled: boolean
  codigoProductoSin: number
  unidadMedida: number
  createdAt: string
}

export interface OrderItemProductColor {
  id: number
  multimedia: string[]
  pdfs: string[]
  createdAt: string
  color: OrderItemColor
  product: OrderItemProduct
}

export interface OrderItemVariant {
  id: number
  createdAt: string
  size: OrderItemSize
  productColor: OrderItemProductColor
}

export interface OrderItem {
  id: number
  quantity: number

  // Lo que falta para completar la cantidad pedida
  missingQuantity?: number

  unit_price: string
  discountValue: number
  totalPrice: string
  createdAt?: string
  variant: OrderItemVariant

  // De donde sale fisicamente cada prenda al despachar. Lo reparte el back: un
  // pedido sale primero del deposito y solo lo que falta del piso (ver el
  // comentario de pendingDispatch* en types/api/variants.ts). Suman `quantity`.
  fromWarehouse?: number
  fromSalesFloor?: number
}

export interface OrderBilling {
  id: number
  ci: string
  name: string | null
  phone: string | null
  email: string | null
  complemento: string | null
  codigoTipoDocumentoIdentidad: number
  createdAt: string
}

export interface OrderFactura {
  id: number
  nitEmisor: string
  razonSocialEmisor: string
  municipio: string
  telefono: string
  numeroFactura: number
  cuf: string
  cufd: string
  codigoSucursal: number
  nombreSucursal: string
  direccion: string
  codigoPuntoVenta: number
  tipoFacturaDocumento: number
  fechaEmision: string
  nombreRazonSocial: string
  codigoTipoDocumentoIdentidad: number
  numeroDocumento: string
  complemento: string
  codigoCliente: string
  codigoMetodoPago: number
  numeroTarjeta: string | null
  montoTotal: string
  montoTotalSujetoIva: string
  codigoMoneda: number
  tipoCambio: string
  montoTotalMoneda: string
  montoGiftCard: string | null
  descuentoAdicional: string
  codigoExcepcion: number
  leyenda: string
  usuario: string
  emails: string[]
  codigoDocumentoSector: number
  estado: 'PENDIENTE' | 'VALIDADA' | 'RECHAZADA' | 'ANULADA' | 'REVERTIDA'
  xml: string
  codigoEmision: string
  createdAt: string
  codigoDescripcion: string | null
  codigoEstado: number | null
  codigoRecepcion: string | null
  mensajesList: any[] | null
  transaccion: boolean | null
  fechaRespuesta: string | null
  detalles: OrderFacturaDetalle[]
}

export interface OrderFacturaDetalle {
  id: number
  actividadEconomica: string
  codigoProductoSin: number
  codigoProducto: string
  descripcion: string
  cantidad: string
  unidadMedida: number
  precioUnitario: string
  montoDescuento: string | null
  numeroSerie: string | null
  numeroImei: string | null
  subTotal: string
}

export interface FedexShipmentDocument {
  url: string
  contentType: string
  copiesToPrint: number
  trackingNumber?: string
  docType: string
}

export interface FedexPieceResponse {
  masterTrackingNumber: string
  trackingNumber: string
  packageDocuments?: FedexShipmentDocument[]
}

export interface FedexTransactionShipment {
  masterTrackingNumber: string
  serviceType: string
  serviceName: string
  shipDatestamp: string

  // Solo con más de un bulto; con uno solo el label vive en pieceResponses
  shipmentDocuments?: FedexShipmentDocument[]
  pieceResponses?: FedexPieceResponse[]
}

export interface FedexShipmentResponse {
  transactionId: string
  output: {
    transactionShipments: FedexTransactionShipment[]
  }
}

// Ojo: es un objeto con los datos del envío, NO una URL
export interface FedexShippingData {
  recipient: {
    personName: string
    emailAddress: string
    phoneNumber: string
    address: {
      streetLines: string[]
      cityName: string
      stateOrProvinceCode: string
      postalCode: string
      countryCode: string
      residential: boolean
    }
  }
  service: {
    serviceType: string
    serviceName: string
    code: string
    amountUSD: number
    amountBOB: number
    currency: string
  }
  packageCount: number
  calculatedWeightKg: number
  totalItemQuantity: number
  unitPriceUsd: number
  customsValueUsd: number
}

export interface OrderActor {
  id: number
  name: string
}

export interface FacturaAnterior {
  id: number
  numeroFactura: number
  cuf: string
  estado: OrderFactura['estado']
  fechaEmision: string
  montoTotal: string
  nombreRazonSocial: string
  numeroDocumento: string
  ordenOriginalId: number | null
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'cancelled'
  | 'completed'
  | 'paid'
  | 'sent'
  | 'expired'
  | 'cancelled_for_edit'

// Con que medios se cobro una venta. El orden lo fija el back
export type PaymentMethodUsed = 'cash' | 'card' | 'card_online' | 'qr' | 'giftCard'

// La correccion de una venta que todavia no se cobro (doc 19 §6.8). Vive en
// la venta que corrige: en el listado no sale como una venta aparte
export interface PendingEdit {

  // El id de la replica: es el que se usa para cobrarla, pedirle el QR o
  // deshacerla. NO es el numero de la venta
  id: number
  totalPrice: string
  amountDue: string

  // Hasta cuando se puede cobrar; despues la correccion se deshace sola
  expiresAt: string | null
}

export interface Order {
  id: number
  type: 'in_store' | 'online'
  status: OrderStatus

  // Desde el 01/12/2026 puede venir:
  //   null    -> venta en tienda que todavia no eligio la forma de pago
  //   'mixed' -> se cobro con mas de un medio (el back lo pone; no se manda)
  // Para MOSTRAR el medio hay que usar `paymentMethods`, no esto
  payment_type: 'cash' | 'card' | 'qr' | 'card_online' | 'mixed' | null

  // Con que se pago, en orden fijo y solo los usados. [] = todavia nada
  paymentMethods?: PaymentMethodUsed[]

  // Cuanto entro por cada medio en ESTA venta
  cashPaid?: string
  cardPaid?: string
  qrPaid?: string
  giftCardApplied?: string

  // Solo en la replica de una edicion: lo ya pagado en la version anterior
  editCredit?: string
  editedAt?: string | null

  // QR anulados en el banco porque cambio la forma de pago o se cancelo la
  // edicion: solo rastro, ya no se pueden pagar
  voidedQrIds?: string[]

  branchTransferId?: number
  codigoMetodoPago: number | null
  enabled: boolean
  shipment_price: number
  totalPrice: string
  address_data: any | null
  trackingCode: string | null
  fedex_shipping_data: FedexShippingData | null
  fedex_shipment_response: FedexShipmentResponse | null
  fedexShipmentCancelled: boolean
  createdAt: string
  expiresAt: string | null
  edited: boolean
  email: string | null
  name_phone: string | null
  inherited_id: number | null
  items: OrderItem[]
  customer: any | null
  shipment: any | null
  address: any | null
  billing: OrderBilling | null
  factura: OrderFactura | null

  // Actores y fechas: null si lo hizo el sistema o el cliente web
  createdBy?: OrderActor | null
  editedBy?: OrderActor | null
  cancelledBy?: OrderActor | null
  sentBy?: OrderActor | null
  paidAt?: string | null
  cancelledAt?: string | null
  sentAt?: string | null
  facturasAnteriores?: FacturaAnterior[]

  // La factura mostrada es de ANTES de una correccion: sigue valiendo, pero
  // no refleja la venta de ahora. Pasa con cualquier correccion, aunque el
  // total no cambie (doc 07 "Factura de una venta editada")
  facturaDesactualizada?: boolean

  // Correccion guardada sin cobrar la diferencia. null = no hay
  pendingEdit?: PendingEdit | null

  // Venta web pagada con tarjeta que llego con la orden vencida y cuya gift
  // card se habia gastado o anulado en el medio: el pago se confirma igual (la
  // plata ya se cobro) y lo que la gift card no alcanzo a cubrir queda aca. El
  // personal lo cobra o lo absorbe; el cliente no ve nada (doc 04)
  giftCardShortfall?: string | null

  // Lo que falta cobrar de una venta `pending`:
  // `totalPrice - advanceApplied - editCredit`. En una replica es la
  // diferencia de la correccion (el mismo numero que `pendingEdit.amountDue`).
  // null si la venta no esta `pending`. Desde el 04/12/2026: antes habia que
  // calcularlo, y la cuenta se olvidaba del anticipo de un pedido
  amountDue?: string | null

  // Plazo del SIN para anular la factura mostrada (instante EXCLUSIVO: el
  // arranque del dia 10 del mes siguiente a la emision). Viene con la factura
  // VALIDADA (anular) o ANULADA (revertir); null en cualquier otro caso
  facturaAnulableHasta?: string | null

  // Instante EXCLUSIVO en que la venta deja de poderse corregir o cancelar
  // (doc 19 §6.0). No lo miran una venta sin cobrar ni una correccion ya
  // empezada
  editableUntil?: string | null
}

export interface BillingInfo {
  ci: string
  name?: string
  phone?: string
  email?: string
  complemento?: string
  codigoTipoDocumentoIdentidad: number
}

export interface BillingSearchResponse {
  id: number
  ci: string
  name: string
  phone: string
  email: string
  complemento: string
  codigoTipoDocumentoIdentidad: number
  createdAt: string
}

// Tipos para parametricas SIAT
export interface TipoDocumentoIdentidad {
  descripcion: string
  codigoClasificador: number
}

// Tipo para eventos significativos del catálogo SIAT
export interface EventoSignificativoParametrica {
  descripcion: string
  codigoClasificador: number
}

// Tipo para actividades económicas SIAT
export interface ActividadEconomica {
  codigoCaeb: string
  descripcion: string
  tipoActividad: string
}

// Métodos de pago SIAT
export const METODOS_PAGO_SIAT = [
  { codigo: 1, descripcion: 'Efectivo' },
  { codigo: 7, descripcion: 'Pago QR' }
] as const

// Actividades económicas SIAT (hardcoded)
export const ACTIVIDADES_ECONOMICAS_SIAT = [
  { codigoCaeb: '477110', descripcion: 'VENTA POR MENOR DE PRENDAS DE VESTIR' }
] as const

// Tipos de producto SIAT
export const TIPOS_PRODUCTO_SIAT = [
  { codigo: 'P1', codigoProductoSin: 99100, descripcion: 'PRENDAS DE VESTIR MUJER' },
  { codigo: 'P2', codigoProductoSin: 99100, descripcion: 'PRENDAS DE VESTIR VARON' }
] as const

export interface ParametricaItem {
  id: number
  methodName: string
  payload: TipoDocumentoIdentidad[]
  createdAt: string
}

export interface ParametricasResponse {
  id: number
  codigoAmbiente: number
  codigoPuntoVenta: number
  codigoSistema: string
  codigoSucursal: number
  codigoCuis: string
  nit: string
  createdAt: string
  parametrica: ParametricaItem[]
}

// Respuesta para actividades económicas (estructura diferente)
export interface ActividadesListaItem {
  id: number
  methodName: string
  payload: {
    RespuestaListaActividades?: {
      transaccion: boolean
      listaActividades: ActividadEconomica[]
    }
  }
  createdAt: string
}

export interface ActividadesResponse {
  id: number
  codigoAmbiente: number
  codigoPuntoVenta: number
  codigoSistema: string
  codigoSucursal: number
  codigoCuis: string
  nit: string
  createdAt: string
  listas: ActividadesListaItem[]
}

export interface ParametricasRequest {
  metodo: string
}

// Tipos para verificar NIT
export interface VerificarNitRequest {
  nitParaVerificacion: number
}

export interface VerificarNitMensaje {
  codigo: number
  descripcion: string
}

export interface VerificarNitResponse {
  success: boolean
  data: {
    RespuestaVerificarNit: {
      mensajesList: VerificarNitMensaje[]
      transaccion: boolean
    }
  }
  timestamp: string
}

export interface CreateOrderRequest {
  items: string

  // Opcional desde el 01/12/2026: sin el, la venta nace sin forma de pago y
  // el reparto se registra despues con PUT /orders/:id/payment, que es lo
  // unico que permite combinar medios o usar una gift card
  payment_type?: 'cash' | 'card' | 'qr' | 'card_online'
  billing: BillingInfo

  // Pedido entre sucursales que el cliente retira con esta venta: el back lo
  // marca retirado y usa su unidad reservada. No lleva branchId (lo resuelve del cajero).
  branchTransferId?: number
}

export interface ConfirmOrderRequest {
  customerId?: string | number
}

export interface ConfirmOrderResponse {
  success: boolean
  orderId: number
  message: string
}
export interface CancelOrderRequest {
  orderId: number
}

export interface CancelOrderResponse {
  success: boolean
  message: string
}
export interface ProductColor {
  id: number
  multimedia: string[]
  pdfs: string[]
  product: {
    id: number
    name: string
    description: string
    price: string
    enabled: boolean
  }
}

export interface Variant {
  id: number
  productColor: ProductColor
}

// GET /orders/pending-count — ventas en linea pagadas y sin enviar.
// Mismo patron que el pending-count de traslados: se consulta cada ~30 s
export interface OrdersPendingCount {
  toShip: number
  toShipFedex: number

  // Guia de FedEx cancelada: esas no se pueden despachar sin un codigo nuevo
  fedexNeedsNewTracking: number

  // null cuando toShip es 0
  oldestPaidAt: string | null

  // La de pago mas antiguo primero
  orderIds: number[]
}

export interface OrdersListParams {
  page?: number
  limit?: number
  type?: 'in_store' | 'online' | 'all'
  startDate?: string
  endDate?: string

  // Desde el 01/12/2026 trae toda venta que USO ese medio, sola o combinada;
  // 'mixed' son las que combinaron varios
  paymentType?: 'cash' | 'card' | 'qr' | 'giftCard' | 'mixed'

  // El back lo acepta aunque no estaba tipado: 'paid' son las online cobradas
  // y sin despachar
  status?: OrderStatus
  orderId?: number
  name?: string
  ci?: string

  // Solo lo manda un ADMIN; MANAGER/CASHIER se resuelven solos en el backend
  branchId?: number
}

export interface OrdersListMeta {
  total: number
  page: number
  lastPage: number
  limit: number
  offset: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

export interface OrdersListResponse {
  data: Order[]
  meta: OrdersListMeta
}

// Tipos para el flujo de pago con QR
export interface GenerateQRRequest {
  orderId: number
  gloss: string
}

export interface GenerateQRResponse {
  id: string
  qr: string // Base64 del QR code
  success: boolean
  message: string
  gloss: string
  orderId: number
}

export type VerifyPaymentResponse =
  | boolean
  | {
      success: boolean
      paid: boolean
      message?: string
    }

// Tipos para sucursales
export interface Branch {
  id: number
  codigoSucursal: number
  name: string
  alias: string
  razonSocial: string
  actividadEconomica: string
  address: string
  departamento: string
  municipio: string
  telefono: string
  active: boolean
  createdAt: string
}

// Tipos para facturación
export interface FacturarRequest {

  // Sin branchId: el back resuelve la sucursal de la sesion y rechaza la orden
  // si no es de la tuya (doc 07, "no es de tu sucursal")
  tipoFacturaDocumento: number
  codigoDocumentoSector: number
  codigoMoneda: number
  tipoCambio: number
  nombreRazonSocial: string
  numeroDocumento: string
  complemento: string
  codigoTipoDocumentoIdentidad: number
  usuario: string
  emails?: string[]
  descuentoAdicional: number
}

export interface FacturaDetalle {
  id: number
  actividadEconomica: string
  codigoProductoSin: number
  codigoProducto: string
  descripcion: string
  cantidad: number
  unidadMedida: number
  precioUnitario: number
  montoDescuento: number | null
  numeroSerie: string | null
  numeroImei: string | null
  subTotal: number
}

export interface Factura {
  id: number
  nitEmisor: number
  razonSocialEmisor: string
  municipio: string
  telefono: string
  numeroFactura: number
  cuf: string
  cufd: string
  codigoSucursal: number
  nombreSucursal: string
  direccion: string
  codigoPuntoVenta: number
  tipoFacturaDocumento: number
  fechaEmision: string
  nombreRazonSocial: string
  codigoTipoDocumentoIdentidad: number
  numeroDocumento: string
  complemento: string
  codigoCliente: string
  codigoMetodoPago: number
  numeroTarjeta: string | null
  montoTotal: number
  montoTotalSujetoIva: number
  codigoMoneda: number
  tipoCambio: number
  montoTotalMoneda: number
  montoGiftCard: number | null
  descuentoAdicional: number
  codigoExcepcion: number
  leyenda: string
  usuario: string
  emails: string[]
  codigoDocumentoSector: number
  estado: string
  xml: string
  codigoEmision: number
  createdAt: string
  codigoDescripcion: string
  codigoEstado: number
  codigoRecepcion: string
  mensajesList: any[] | null
  transaccion: boolean
  fechaRespuesta: string
  detalles: FacturaDetalle[]
  order?: Order
}

export interface FacturarResponse {
  response: {
    codigoDescripcion: string
    codigoEstado: number
    codigoRecepcion: string
    transaccion: boolean
  }
  factura: Factura
}

// Tipos para CUFD (Código Único de Factura Diaria)
export interface Cufd {
  id: number
  codigoAmbiente: number
  codigoModalidad: number
  codigoPuntoVenta: number
  codigoSistema: string
  codigoSucursal: number
  codigoCuis: string
  nit: string
  codigo: string
  codigoControl: string
  direccion: string
  fechaVigencia: string
  transaccion: boolean
  createdAt: string
}

// Tipos para CAFC (Código de Autorización de Facturación por Contingencia)
export interface Cafc {
  id: number
  codigo: string
  numeroInicial: string
  numeroFinal: string
  ultimoNumero: string
  createdAt: string
}

export interface CafcCreateRequest {
  codigo: string
  numeroInicial: number
  numeroFinal: number
}

// Request para facturación por contingencia (extiende facturación normal)
export interface FacturarContingenciaRequest extends FacturarRequest {
  cafc: string
  eventoSignificativoId: number
  fechaEmision: string
  numeroTarjeta?: string | null
  montoGiftCard?: number
}

// Tipos para Eventos Significativos
export interface EventoSignificativo {
  id: number
  codigoAmbiente: number
  codigoMotivoEvento: number
  codigoPuntoVenta: number
  codigoSistema: string
  codigoSucursal: number
  codigoCufd: string
  cufdEvento: string
  codigoCuis: string
  descripcion: string
  fechaHoraFinEvento: string
  fechaHoraInicioEvento: string
  nit: string
  codigoRecepcionEventoSignificativo: string
  transaccion: boolean
  fechaRespuesta: string
}

export interface EventoSignificativoRequest {
  codigoMotivoEvento: number
  cufdId: number
  descripcion: string
  fechaHoraInicioEvento: string
  fechaHoraFinEvento: string
}

// Tipos para Paquetes de Contingencia
export interface Paquete {
  id: number
  codigoAmbiente: number
  codigoPuntoVenta: number
  codigoSistema: string
  codigoSucursal: number
  nit: string
  codigoDocumentoSector: number
  codigoEmision: string
  codigoModalidad: number
  codigoCufd: string
  codigoCuis: string
  tipoFacturaDocumento: number
  archivo: string
  fechaEnvio: string
  hashArchivo: string
  cafc: string
  cantidadFacturas: number
  codigoEvento: number
  codigoDescripcion: string | null
  codigoEstado: number | null
  codigoRecepcion: string | null
  mensajesList: any[] | null
  transaccion: boolean | null
  fechaRespuesta: string | null
}

export interface PaqueteContingenciaRequest {
  eventoSignificativoId: number
  cafc: string
}

export interface EventoByCafc {
  eventoSignificativoId: number
  cantidadFacturas: number
  fechaDesde: string
  fechaHasta: string
}

export interface PaqueteValidacionRequest {
  codigoRecepcion: string
}

export interface PaquetesListParams {
  branchId?: number
  codigoPuntoVenta?: number
  page?: number
  limit?: number
}

// Tipo para CUFD disponible por CAFC (para paquetes de contingencia)
export interface CufdByCafc {
  cufd: string
  cantidadFacturas: number
  fechaDesde: string
  fechaHasta: string
}

export interface PaquetesListResponse {
  data: Paquete[]
  meta: OrdersListMeta
}

// Motivos de Evento Significativo
export const MotivoEventoSignificativo = {
  CORTE_INTERNET: 1,
  INACCESIBILIDAD_SIAT: 2,
  VIRUS_FALLA_SOFTWARE: 3,
  CORTE_ENERGIA: 4,
  OTRO: 5
} as const

export const MotivoEventoDescripcion: Record<number, string> = {
  5: 'VIRUS INFORMÁTICO O FALLA DE SOFTWARE',
  6: 'CAMBIO DE INFRAESTRUCTURA DE SISTEMA O FALLA DE HARDWARE',
  7: 'CORTE DE SUMINISTRO DE ENERGIA ELÉCTRICA'
}

// Tipos para Facturación Online (otras sucursales)
export interface FacturacionOnlineDetalle {
  actividadEconomica: string
  codigoProductoSin: number
  codigoProducto: string
  descripcion: string
  cantidad: number
  unidadMedida: number
  precioUnitario: number
  montoDescuento: number
}

export interface FacturacionOnlineRequest {

  // Opcionales y además ignorados desde el 23/10/2026: el back los toma de los
  // datos SIAT de la sucursal del codigoSucursal. Un cajero no los tiene.
  razonSocialEmisor?: string
  municipio?: string
  telefono?: string
  nombreSucursal?: string
  tipoFacturaDocumento: number
  nombreRazonSocial: string
  codigoTipoDocumentoIdentidad: number
  numeroDocumento: string
  complemento?: string
  codigoCliente: string
  codigoMetodoPago: number
  numeroTarjeta?: string | null
  codigoMoneda: number
  tipoCambio: number
  montoGiftCard?: number
  descuentoAdicional: number
  usuario: string
  emails?: string[]
  codigoDocumentoSector: number
  detalles: FacturacionOnlineDetalle[]
}

export interface FacturacionListParams {

  // Sucursal del SISTEMA, no el codigo SIAT: el back lo resuelve de sus datos.
  // Ya no acepta `codigoSucursal` (400) y sin `branchId` responde 403.
  branchId: number

  // Opcional: sin el, todos los puntos de venta de la sucursal
  codigoPuntoVenta?: number
  search?: string
  page?: number
  limit?: number
  fechaInicio?: string
  fechaFin?: string
}

export interface FacturacionListResponse {
  data: Factura[]
  meta: OrdersListMeta
  totalFacturado: number
}
