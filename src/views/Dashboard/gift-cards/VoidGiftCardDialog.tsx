'use client'

// Anular una gift card y devolverle la plata al cliente (doc 18 §5).
//
// Pide el código a propósito: la gift card es al portador, así que para
// devolver la plata hay que tener la tarjeta a la vista. El código
// enmascarado del listado no sirve — es justamente lo que evita que alguien
// anule una ajena. Sirve escanear su QR (que lleva el enlace de la tarjeta),
// el token o el código tipeado: el back acepta los tres.
//
// El back hace tres cosas en orden: anula la factura en SIAT, devuelve el
// monto en efectivo de la caja de quien anula, y la deja anulada. Si SIAT
// rechaza la anulación (pasó el plazo), no se anula nada.

import { useEffect, useState } from 'react'

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import { useVoidGiftCard } from '@/hooks/useGiftCards'
import type { GiftCard } from '@/types/api/giftCards'

type Props = {
  giftCard: GiftCard | null
  onClose: () => void
  showMessage: (message: string, severity: 'success' | 'error') => void
}

const money = (valor: string | number) => `Bs ${Number(valor ?? 0).toFixed(2)}`

const VoidGiftCardDialog = ({ giftCard, onClose, showMessage }: Props) => {
  const [codigo, setCodigo] = useState('')
  const [motivo, setMotivo] = useState('')

  const anular = useVoidGiftCard()

  useEffect(() => {
    setCodigo('')
    setMotivo('')
  }, [giftCard])

  if (!giftCard) return null

  const confirmar = async () => {
    try {
      await anular.mutateAsync({
        id: giftCard.id,
        data: { code: codigo.trim(), note: motivo.trim() }
      })
      showMessage(`Gift card #${giftCard.id} anulada. Devuelva ${money(giftCard.balance)} en efectivo.`, 'success')
      onClose()
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo anular la gift card', 'error')
    }
  }

  return (
    <Dialog open onClose={anular.isPending ? undefined : onClose} maxWidth='xs' fullWidth>
      <DialogTitle>
        <Typography fontWeight='bold'>Anular la gift card #{giftCard.id}</Typography>
      </DialogTitle>

      <DialogContent>
        <Alert severity='warning' sx={{ mb: 4 }}>
          Se le devuelven <strong>{money(giftCard.balance)}</strong> en efectivo <strong>de su caja</strong>, y la
          gift card deja de valer. Esta acción no se puede deshacer.
        </Alert>

        {/* El back acepta el código, el enlace del QR o el token, y el texto
            va tal cual: un token distingue mayúsculas de minúsculas */}
        <CustomTextField
          fullWidth
          label='QR o código de la gift card'
          placeholder='Escaneá el QR o escribí GC-7K3P-9QXM'
          value={codigo}
          onChange={e => setCodigo(e.target.value)}
          helperText='Pídaselo al cliente: sin la tarjeta a la vista no se devuelve la plata'
          sx={{ mb: 4 }}
        />

        <CustomTextField
          fullWidth
          multiline
          rows={2}
          label='Motivo'
          placeholder='El cliente se arrepintió'
          value={motivo}
          error={!motivo.trim()}
          helperText={!motivo.trim() ? 'Obligatorio' : undefined}
          onChange={e => setMotivo(e.target.value)}
        />

        <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 3 }}>
          Primero se anula la factura en SIAT y puede tardar unos segundos. Si SIAT la rechaza porque pasó el plazo,
          no se anula nada y la gift card sigue valiendo.
        </Typography>
      </DialogContent>

      <DialogActions sx={{ p: 2, gap: 1 }}>
        <Button onClick={onClose} variant='outlined' disabled={anular.isPending} fullWidth>
          No, volver
        </Button>
        <Button
          onClick={confirmar}
          color='error'
          variant='contained'
          fullWidth
          disabled={anular.isPending || !codigo.trim() || !motivo.trim()}
          startIcon={anular.isPending ? <CircularProgress size={16} color='inherit' /> : null}
        >
          {anular.isPending ? 'Anulando...' : 'Sí, anular y devolver'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default VoidGiftCardDialog
