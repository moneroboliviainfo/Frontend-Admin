// Lista de preparacion de un aviso de reposicion por atender: arma los datos y
// los imprime. La usan el menu de impresion de cada fila y el detalle del aviso.
//
// El aviso no trae stock ni SKU: se piden igual que en "Atender"
// (AttendReplenishmentModal), una llamada por color de producto con la tienda
// destino como branchId (obligatorio para el admin). Mismas claves de cache:
// si se acaba de abrir Atender, no se vuelve a pedir nada.

import type { QueryClient } from '@tanstack/react-query'

import { branchTransferService } from '@/services/branchTransferService'
import { variantService } from '@/services/variantService'
import type { BranchTransfer } from '@/types/api/branchTransfer'
import type { VariantSize } from '@/types/api/variants'
import { printPickingList, printPickingListBluetooth } from '@/utils/receptionReceipt'
import type { PickingList } from '@/utils/receptionReceipt'

// Solo un aviso que la central todavia no atendio. Despues, el papel es el remito
export const isPendingNotice = (transfer: BranchTransfer) =>
  transfer.type === 'replenishment' && !!transfer.fromRequest && transfer.status === 'pending_dispatch'

const loadPickingList = async (queryClient: QueryClient, transferId: number): Promise<PickingList> => {
  // Detalle fresco: la tienda puede haber agregado o quitado variantes
  const transfer = await queryClient.fetchQuery({
    queryKey: ['branch-transfer', transferId],
    queryFn: () => branchTransferService.getTransfer(transferId),
    staleTime: 0
  })

  const productColorIds = [
    ...new Set(transfer.items.map(item => item.variant?.productColor?.id).filter(Boolean))
  ] as number[]

  // Si falla el stock de un color se imprime igual, con "?" en esas prendas:
  // la hoja sigue sirviendo para buscar
  const stockBySize: Record<number, VariantSize> = {}

  await Promise.all(
    productColorIds.map(async productColorId => {
      try {
        const variant = await queryClient.fetchQuery({
          queryKey: ['variant', productColorId, transfer.destinationBranchId],
          queryFn: () => variantService.getVariantById(productColorId, transfer.destinationBranchId),
          staleTime: 0
        })

        ;(variant?.variants || []).forEach(size => {
          if (size.id) stockBySize[Number(size.id)] = size
        })
      } catch {
        // sin stock para ese color
      }
    })
  )

  // Ordenada para recorrer la bodega sin ir y volver: producto, color y talla
  const items = [...transfer.items].sort(
    (a, b) =>
      (a.variant?.productColor?.product?.name || '').localeCompare(b.variant?.productColor?.product?.name || '', 'es') ||
      (a.variant?.productColor?.color?.name || '').localeCompare(b.variant?.productColor?.color?.name || '', 'es') ||
      (a.variant?.size?.id ?? 0) - (b.variant?.size?.id ?? 0)
  )

  return {
    transferId: transfer.id,
    destination: transfer.destinationBranch?.name || 'la sucursal',
    requestedBy: transfer.requestedBy?.name,
    requestedAt: transfer.requestedAt,
    note: transfer.note,
    lines: items.map(item => {
      const size = stockBySize[item.variantId]
      const productColor = item.variant?.productColor

      return {
        label: `${productColor?.product?.name || 'Producto'} · ${productColor?.color?.name || ''} · Talla ${item.variant?.size?.name || ''}`,
        sku: size?.sku,
        central: size ? (size.centralWarehouseStock ?? 0) : null,
        store: size ? (size.availableStock ?? 0) + (size.warehouseStock ?? 0) : null
      }
    })
  }
}

// Desde la PC. La ventana se abre YA, en el clic: si se abriera despues de
// pedir el stock, el navegador la bloquea como ventana emergente
export const printPickingFromPc = async (queryClient: QueryClient, transferId: number) => {
  const target = window.open('', '_blank', 'width=900,height=700')

  if (!target) return

  target.document.write('<p style="font-family: Arial; padding: 20px">Preparando la lista…</p>')

  try {
    printPickingList(await loadPickingList(queryClient, transferId), target)
  } catch {
    target.document.open()
    target.document.write(
      '<p style="font-family: Arial; padding: 20px">No se pudo cargar el aviso para la lista de preparación. Cierre esta ventana e intente de nuevo.</p>'
    )
    target.document.close()
  }
}

export const printPickingFromPhone = async (queryClient: QueryClient, transferId: number) =>
  printPickingListBluetooth(await loadPickingList(queryClient, transferId))
