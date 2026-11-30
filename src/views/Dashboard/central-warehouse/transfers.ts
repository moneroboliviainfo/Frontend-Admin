import type { LabelBatchRow } from '@/components/labels/LabelBatchDialog'
import type { DispatchNote, ReceptionReceipt } from '@/utils/receptionReceipt'
import type {
  BranchTransfer,
  BranchTransferItem,
  BranchTransferStatus,
  TransferAction
} from '@/types/api/branchTransfer'

type ChipColor = 'primary' | 'success' | 'error' | 'warning' | 'secondary' | 'info'

// Solo tiene sentido con el traslado cerrado: mientras esta en camino receivedQuantity
// es null y no significa "llego cero", significa "todavia no llego".
export const missingUnits = (item: BranchTransferItem, status: BranchTransferStatus) => {
  if (status !== 'received' && status !== 'not_found' && status !== 'lost') return 0

  const dispatched = item.dispatchedQuantity ?? 0

  // En una reposicion quantity es null: lo que la central no mando no es un faltante
  const notFound = item.quantity === null ? 0 : item.quantity - dispatched

  // En un traslado perdido lo despachado ya se dio por perdido: solo queda revisar lo que nunca salio
  if (status === 'lost') return notFound

  return notFound + (dispatched - (item.receivedQuantity ?? 0))
}

// Lo pedido o, si ya salio, lo despachado. Una reposicion sin atender no tiene cantidades
export const itemUnits = (item: BranchTransferItem) => item.dispatchedQuantity ?? item.quantity ?? 0

export const transferUnits = (transfer: BranchTransfer) =>
  transfer.items.reduce((sum, item) => sum + itemUnits(item), 0)

// Las etiquetas de las prendas de un traslado, para imprimirlas en lote con el
// mismo dialogo que Productos → Variantes.
//
// La cantidad sugerida es lo que hay de verdad: lo RECIBIDO si ya se recibio
// (si salieron 5 y llegaron 4, hay 4 prendas que etiquetar), y lo despachado
// mientras va en camino.
//
// Los items de un traslado no traen `sku`, asi que en la etiqueta esa linea
// cae al id de la variante. El QR es el mismo: codifica ese id, no el sku.
// `cantidadPorDefecto` es para una reposicion que la central todavia no atendio:
// la tienda pide la variante SIN cantidad (la decide la central), asi que no hay
// nada que sugerir y se arranca en esa cantidad para poder editarla a mano
export const labelRowsOf = (transfer: BranchTransfer, cantidadPorDefecto = 0): LabelBatchRow[] =>
  transfer.items
    .map(item => {
      const decidida = item.receivedQuantity ?? itemUnits(item)
      const cantidad = decidida || cantidadPorDefecto

      return {
        variantId: item.variantId,
        productName: item.variant?.productColor?.product?.name || 'Producto',
        colorName: item.variant?.productColor?.color?.name || '',
        colorCode: item.variant?.productColor?.color?.code,
        sizeName: item.variant?.size?.name || '',
        quantity: cantidad,
        hint: !decidida
          ? 'pedida sin cantidad'
          : item.receivedQuantity != null
            ? `${cantidad} recibidas`
            : `${cantidad} en el envío`
      }
    })
    .filter(row => row.quantity > 0)

// El remito del envio: lo que salio de la bodega. Vive aca porque lo imprimen
// Envios y el historial de reposiciones, y tienen que sacar el mismo papel.
//
// Solo lo que va en la caja: en una reposicion la central puede dejar lineas en
// 0 ("las L no habia") y en el papel confundirian al que cuenta en destino.
// En una reposicion notFoundNote es la nota de la central para la tienda (doc
// 15 §1.4): va en el remito para que sepan por que no llego algo
export const dispatchNoteOf = (transfer: BranchTransfer): DispatchNote => ({
  transferId: transfer.id,
  destination: transfer.destinationBranch?.name || 'la sucursal',
  dispatchedBy: transfer.dispatchedBy?.name || 'Bodega Central',
  lines: transfer.items
    .map(item => ({
      label: itemLabel(item),
      quantity: item.dispatchedQuantity ?? item.quantity ?? 0
    }))
    .filter(line => line.quantity > 0),
  ...(transfer.fromRequest && transfer.notFoundNote ? { note: transfer.notFoundNote } : {})
})

// El comprobante de lo que la tienda conto al recibir. Se arma desde el
// traslado ya recibido, asi que se puede reimprimir cuando se pierde el papel.
//
// `receivedLocation` (donde entro la mercaderia) no lo traen los traslados
// viejos: ahi esa linea sale en blanco y el resto va completo
export const receptionReceiptOf = (transfer: BranchTransfer): ReceptionReceipt => ({
  transferId: transfer.id,
  origin: transfer.sourceBranch?.name || 'Bodega Central',
  destination: transfer.destinationBranch?.name || 'esta sucursal',
  location:
    transfer.receivedLocation === 'sales_floor'
      ? 'Tienda'
      : transfer.receivedLocation === 'warehouse'
        ? 'Bodega de la sucursal'
        : '—',
  note: transfer.receiveNote || undefined,
  receivedBy: transfer.receivedBy?.name || '—',
  dispatchedBy: transfer.dispatchedBy?.name,
  lines: transfer.items
    .filter(item => (item.dispatchedQuantity ?? 0) > 0)
    .map(item => ({
      label: itemLabel(item),
      dispatched: item.dispatchedQuantity ?? 0,
      received: item.receivedQuantity ?? 0
    }))
})

export const itemLabel = (item: BranchTransferItem) => {
  const productColor = item.variant?.productColor

  return `${productColor?.product?.name || 'Producto'} · ${productColor?.color?.name || ''} · Talla ${
    item.variant?.size?.name || ''
  }`
}

// Respaldo por si el back no manda stageLabel (version vieja)
const statusFallback: Record<BranchTransferStatus, { label: string; color: ChipColor }> = {
  pending_payment: { label: 'Esperando pago', color: 'warning' },
  pending_dispatch: { label: 'Por despachar', color: 'warning' },
  in_transit: { label: 'En camino', color: 'primary' },
  not_found: { label: 'No encontrado', color: 'error' },
  received: { label: 'Recibido', color: 'success' },
  lost: { label: 'Perdido', color: 'error' },
  cancelled: { label: 'Anulado', color: 'secondary' }
}

const stageColors: Record<string, ChipColor> = {
  to_attend: 'warning',
  awaiting_central: 'warning',
  awaiting_payment: 'warning',
  payment_expired: 'error',
  awaiting_dispatch: 'warning',
  to_dispatch: 'warning',
  to_receive: 'primary',
  in_transit: 'primary',
  received: 'success',
  delivered: 'success',
  awaiting_customer: 'info',
  picked_up: 'success',
  not_picked_up: 'secondary',
  pickup_expired: 'error',
  rejected: 'error',
  not_found: 'error',
  lost: 'error',
  cancelled: 'secondary'
}

// El back calcula la etapa segun quien mira: no traducir status a mano (doc 15 §4)
export const stageOf = (transfer: BranchTransfer): { label: string; color: ChipColor } => {
  const fallback = statusFallback[transfer.status] || { label: transfer.status, color: 'secondary' as const }

  if (!transfer.stageLabel) return fallback

  return {
    label: transfer.stageLabel,
    color: (transfer.stage && stageColors[transfer.stage]) || fallback.color
  }
}

// allowedActions viene filtrado por rol, sucursal, plazos y plata. Si el back no lo manda
// (version vieja) se usa la regla que ya tenia cada pantalla
export const canDo = (transfer: BranchTransfer, action: TransferAction, fallback: boolean) =>
  transfer.allowedActions ? transfer.allowedActions.includes(action) : fallback

// Pedido "para la tienda": una tienda reponiendo su stock desde otra, sin
// cliente ni cobro. Desde el 24/11/2026 el back lo distingue el mismo con
// `forCustomer`, lo deja fuera de awaitingPickup y no aparta la prenda.
//
// El respaldo de abajo es para los traslados viejos que no traen el campo: sin
// anticipo y sin cliente solo podia ser este (para un cliente siempre se cobra
// al pedir, no hay pedidos fiados)
export const isRestockRequest = (transfer: BranchTransfer) => {
  if (transfer.type !== 'branch_request') return false

  if (transfer.forCustomer !== undefined) return !transfer.forCustomer

  return !transfer.advanceAmount && !transfer.customerName
}

// Lo contrario, para los textos: "Para un cliente" / "Para la tienda"
export const isCustomerRequest = (transfer: BranchTransfer) =>
  transfer.type === 'branch_request' && !isRestockRequest(transfer)

export const hasPendingReview = (transfer: BranchTransfer) =>
  transfer.pendingReview ?? transfer.discrepancyStatus === 'pending_review'
