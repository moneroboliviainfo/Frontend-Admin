// Formato y etiquetas de una orden, compartidos por el modal de detalle y sus
// secciones. Se movieron aca tal cual estaban en SaleDetailsModal: son funciones
// puras, sin estado ni hooks, asi que no cambia nada de la logica.

import type { Order } from '@/types/api/sales'

export const getEstadoColor = (estado: string): 'primary' | 'error' | 'success' | 'warning' => {
  switch (estado) {
    case 'pending':
      return 'warning'
    case 'cancelled':
      return 'error'
    case 'paid':
    case 'completed':
      return 'success'
    case 'confirmed':
      return 'primary'
    case 'sent':
      return 'primary'
    case 'expired':
      return 'error'
    case 'cancelled_for_edit':
      return 'warning'
    default:
      return 'primary'
  }
}

export const getEstadoLabel = (estado: string): string => {
  const labels: Record<string, string> = {
    pending: 'Pendiente',
    cancelled: 'Cancelado',
    paid: 'Pagado',
    completed: 'Completado',
    confirmed: 'Confirmado',
    sent: 'Enviado',
    expired: 'Expirado',
    cancelled_for_edit: 'En Edición'
  }

  return labels[estado] || estado
}

const NOMBRE_DEL_MEDIO: Record<string, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  card_online: 'Tarjeta Online',
  qr: 'QR',
  giftCard: 'Gift card'
}

export const getPaymentLabel = (paymentType: string): string => NOMBRE_DEL_MEDIO[paymentType] || paymentType

// Con qué se cobró una venta, para mostrar.
//
// Desde el 01/12/2026 una venta en tienda se puede pagar con varios medios a
// la vez, y `payment_type` dejó de alcanzar: viene `null` mientras no se
// eligió la forma de pago, y `"mixed"` cuando hubo más de uno —que no le dice
// nada a nadie—. El detalle real está en `paymentMethods`, en orden fijo.
//
// Se cae a `payment_type` para las ventas viejas, que no traen la lista
export const medioDePago = (order: Order): string => {
  if (order.paymentMethods?.length) {
    return order.paymentMethods.map(getPaymentLabel).join(' + ')
  }

  // Sin forma de pago: en una venta `pending` es un paso que falta, pero en
  // una ya cobrada sería mentira decir "sin cobrar" (pasa con datos viejos a
  // los que les falta el campo)
  if (!order.payment_type) return order.status === 'pending' ? 'Sin cobrar' : '—'

  return getPaymentLabel(order.payment_type)
}

// trackingCode puede venir null aunque el envio exista: ahi vale el de la respuesta de FedEx
export const getFedexTrackingNumber = (order: Order): string | null => {
  return (
    order.trackingCode || order.fedex_shipment_response?.output?.transactionShipments?.[0]?.masterTrackingNumber || null
  )
}

export const getFedexPdfUrl = (order: Order): string | null => {
  const shipment = order.fedex_shipment_response?.output?.transactionShipments?.[0]

  if (!shipment) return null

  const merged = shipment.shipmentDocuments?.find(doc => doc.contentType === 'MERGED_LABEL_DOCUMENTS')

  if (merged?.url) return merged.url
  if (shipment.shipmentDocuments?.[0]?.url) return shipment.shipmentDocuments[0].url

  // Con un solo bulto no hay documento combinado
  return shipment.pieceResponses?.[0]?.packageDocuments?.[0]?.url || null
}

export const getTipoLabel = (tipo: string): string => {
  return tipo === 'in_store' ? 'En Tienda' : 'En Línea'
}

export const formatDate = (dateString: string): string => {
  const date = new Date(dateString)

  return date.toLocaleDateString('es-BO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// El NÚMERO de la venta, que es lo único que se le muestra a la gente.
//
// Al corregir una venta el backend crea otra orden (la réplica) con un `id`
// nuevo y guarda en `inherited_id` el número original. Para el cliente, el
// cajero y la factura sigue siendo la misma venta: siempre se muestra
// `inherited_id ?? id` (doc 19 §6.8)
export const numeroDeVenta = (order: Pick<Order, 'id' | 'inherited_id'>): number => order.inherited_id ?? order.id

// Hasta cuándo se puede corregir o cancelar una venta cobrada (doc 19 §6.0).
//
// `editableUntil` es exclusivo: es el arranque del día siguiente al último,
// así que para mostrar el último día hay que restarle un instante.
//
// Sin el campo (ventas leídas antes del 03/12/2026) no se asume nada: se
// deja operar y, si el plazo venció, el backend responde 409 con su mensaje
export const plazoDeEdicionVencido = (order: Order): boolean => {
  if (!order.editableUntil) return false

  return Date.now() >= new Date(order.editableUntil).getTime()
}

export const ultimoDiaParaEditar = (order: Order): string | null => {
  if (!order.editableUntil) return null

  return new Date(new Date(order.editableUntil).getTime() - 1).toLocaleDateString('es-BO')
}

// El último día en que el SIN deja anular (o revertir la anulación de) la
// factura que muestra la venta: el backend manda `facturaAnulableHasta`, que
// es el instante EXCLUSIVO en que vence (el arranque del día siguiente).
//
// null = no hay plazo que mostrar (no hay factura, o su estado no admite
// ninguna de las dos cosas)
export const ultimoDiaParaAnular = (order: Order): string | null => {
  if (!order.facturaAnulableHasta) return null

  return new Date(new Date(order.facturaAnulableHasta).getTime() - 1).toLocaleDateString('es-BO')
}

export const seVencioElPlazoParaAnular = (order: Order): boolean => {
  if (!order.facturaAnulableHasta) return false

  return Date.now() >= new Date(order.facturaAnulableHasta).getTime()
}
