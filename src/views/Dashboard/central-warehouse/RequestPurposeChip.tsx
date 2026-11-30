'use client'

// Para qué es un pedido entre sucursales: "Para un cliente" (cobrado al
// encargarlo, se aparta y lo retira él) o "Para la sucursal" (sin cobro ni
// cliente, entra al stock y se vende como cualquier prenda).
//
// Son dos cosas distintas con el mismo aspecto en una tabla: sin esto, el
// cajero no sabe si lo que llegó está esperando a alguien o puede venderlo.
//
// Lo dice `forCustomer` desde el 24/11/2026; en los pedidos anteriores se
// deduce (ver isRestockRequest).

import Chip from '@mui/material/Chip'

import type { BranchTransfer } from '@/types/api/branchTransfer'
import { isRestockRequest } from './transfers'

type Props = {
  transfer: BranchTransfer
  size?: 'small' | 'medium'
}

const RequestPurposeChip = ({ transfer, size = 'small' }: Props) => {
  // Solo los pedidos entre sucursales tienen las dos clases
  if (transfer.type !== 'branch_request') return null

  const paraLaSucursal = isRestockRequest(transfer)

  return (
    <Chip
      label={paraLaSucursal ? 'Para la sucursal' : 'Para un cliente'}
      size={size}
      variant='tonal'
      color={paraLaSucursal ? 'secondary' : 'info'}
    />
  )
}

export default RequestPurposeChip
