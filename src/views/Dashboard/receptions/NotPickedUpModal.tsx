'use client'

// Marcar que el cliente no vino a retirar su pedido.
//
// Sale de AwaitingPickupTable tal cual estaba, para poder hacerlo también
// desde la vista única de Traslados.
//
// El motivo es obligatorio SIEMPRE desde el 24/11/2026: todo pedido para un
// cliente se cobra al encargarlo, así que marcarlo no retirado siempre le hace
// perder plata, y la nota queda como constancia de por qué.

import { useEffect, useState } from 'react'

import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Alert from '@mui/material/Alert'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import { useMarkPickup } from '@/hooks/useBranchTransfers'
import type { BranchTransfer } from '@/types/api/branchTransfer'

const money = (value: string | null) => `Bs ${Number(value ?? 0).toFixed(2)}`

type Props = {
  transfer: BranchTransfer | null
  onClose: () => void
  showMessage: (message: string, severity: 'success' | 'error') => void
}

const NotPickedUpModal = ({ transfer, onClose, showMessage }: Props) => {
  const [note, setNote] = useState('')

  const markPickup = useMarkPickup()

  useEffect(() => {
    setNote('')
  }, [transfer])

  // Si pagó un anticipo y todavía no lo perdió, marcarlo acá se lo hace perder
  const pierdeElAnticipo = !!transfer?.advancePaidAt && !transfer?.advanceForfeited

  const handleNotPickedUp = async () => {
    if (!transfer) return

    try {
      await markPickup.mutateAsync({
        transferId: transfer.id,
        data: { status: 'not_picked_up', note: note.trim() }
      })

      showMessage(`Pedido #${transfer.id} marcado como no retirado`, 'success')
      onClose()
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo marcar', 'error')
    }
  }

  if (!transfer) return null

  return (
    <Dialog open onClose={onClose} maxWidth='xs' fullWidth>
      <DialogTitle>Marcar como no retirado</DialogTitle>

      <DialogContent>
        <Alert severity='warning' sx={{ mb: 4 }}>
          La prenda <strong>deja de estar apartada</strong> para {transfer.customerName || 'el cliente'} y vuelve a
          estar disponible para la venta. Esta acción no se puede deshacer.
        </Alert>

        {pierdeElAnticipo && (
          <Alert severity='error' sx={{ mb: 4 }}>
            El cliente <strong>pierde los {money(transfer.advanceAmount)}</strong> que pagó al encargar el pedido.
            Confírmelo con él antes de marcarlo.
          </Alert>
        )}

        <CustomTextField
          fullWidth
          multiline
          rows={2}
          label='Motivo'
          placeholder='El cliente desistió del pedido'
          value={note}
          onChange={e => setNote(e.target.value)}
          error={!note.trim()}
          helperText={
            !note.trim()
              ? pierdeElAnticipo
                ? 'Obligatorio: queda como constancia de que perdió lo que pagó'
                : 'Obligatorio'
              : ''
          }
        />
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} color='secondary' disabled={markPickup.isPending}>
          Volver
        </Button>
        <Button
          onClick={handleNotPickedUp}
          variant='contained'
          color='error'
          disabled={markPickup.isPending || !note.trim()}
          startIcon={markPickup.isPending ? <CircularProgress size={16} /> : undefined}
        >
          {markPickup.isPending ? 'Marcando...' : 'Confirmar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default NotPickedUpModal
