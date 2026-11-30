'use client'

// Devolverle al cliente lo que pagó por un pedido que no se pudo cumplir.
//
// Sale de RefundsTable tal cual estaba, para que también se pueda hacer desde
// la vista única de Traslados sin tener dos versiones del mismo diálogo.
//
// La plata sale de la caja de la sucursal, que tiene que estar abierta: ese
// control lo hace el back.

import { useEffect, useState } from 'react'

import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Alert from '@mui/material/Alert'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import { useRefundRequest } from '@/hooks/useBranchTransfers'
import type { BranchTransfer } from '@/types/api/branchTransfer'

const money = (value: string | null) => `Bs ${Number(value ?? 0).toFixed(2)}`

type Props = {
  transfer: BranchTransfer | null
  onClose: () => void
  showMessage: (message: string, severity: 'success' | 'error') => void
}

const RefundRequestModal = ({ transfer, onClose, showMessage }: Props) => {
  const [note, setNote] = useState('')

  const refund = useRefundRequest()

  useEffect(() => {
    setNote('')
  }, [transfer])

  const handleRefund = async () => {
    if (!transfer) return

    try {
      await refund.mutateAsync({ transferId: transfer.id, data: note.trim() ? { note: note.trim() } : {} })
      showMessage(`Se devolvieron ${money(transfer.refundPending)} del pedido #${transfer.id}`, 'success')
      onClose()
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo devolver', 'error')
    }
  }

  if (!transfer) return null

  return (
    <Dialog open onClose={onClose} maxWidth='xs' fullWidth>
      <DialogTitle>Devolver {money(transfer.refundPending)}</DialogTitle>

      <DialogContent>
        <Alert severity='warning' sx={{ mb: 4 }}>
          Entregue <strong>{money(transfer.refundPending)}</strong> en efectivo a{' '}
          {transfer.customerName || 'el cliente'} y recién entonces confirme. Sale de la caja de su sucursal, que debe
          estar abierta.
        </Alert>

        <CustomTextField
          fullWidth
          multiline
          rows={2}
          label='Nota (opcional)'
          placeholder='Se le devolvió en efectivo'
          value={note}
          onChange={e => setNote(e.target.value)}
        />
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} color='secondary' disabled={refund.isPending}>
          Volver
        </Button>
        <Button
          onClick={handleRefund}
          variant='contained'
          disabled={refund.isPending}
          startIcon={refund.isPending ? <CircularProgress size={16} /> : <i className='tabler-check' />}
        >
          {refund.isPending ? 'Registrando...' : 'Confirmar devolución'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default RefundRequestModal
