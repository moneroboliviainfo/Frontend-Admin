'use client'

// Corregir el correo de una gift card y reenviársela al nuevo (doc 18 §12).
//
// Solo ADMIN/SUPERVISOR, y con nota obligatoria: si el personal de caja
// pudiera cambiar la dirección, podría mandarse la tarjeta a sí mismo. Por eso
// el cambio queda registrado con quién, cuándo y por qué.

import { useEffect, useState } from 'react'

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'

import CustomTextField from '@core/components/mui/TextField'
import { useUpdateGiftCardEmail } from '@/hooks/useGiftCards'
import type { GiftCard } from '@/types/api/giftCards'

type Props = {
  giftCard: GiftCard | null
  onClose: () => void
  showMessage: (mensaje: string, severidad: 'success' | 'error') => void
}

const esCorreo = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim())

const FixGiftCardEmailDialog = ({ giftCard, onClose, showMessage }: Props) => {
  const corregir = useUpdateGiftCardEmail()

  const [email, setEmail] = useState('')
  const [nota, setNota] = useState('')

  useEffect(() => {
    setEmail('')
    setNota('')
  }, [giftCard])

  if (!giftCard) return null

  const correoMal = !esCorreo(email)

  // El back responde 400 si es el mismo: ahí lo que corresponde es reenviar
  const mismoCorreo = email.trim().toLowerCase() === (giftCard.email || '').toLowerCase()

  const confirmar = async () => {
    try {
      const respuesta = await corregir.mutateAsync({
        id: giftCard.id,
        data: { email: email.trim(), note: nota.trim() }
      })

      showMessage(
        respuesta.sentTo
          ? `Gift card reenviada a ${respuesta.sentTo}`
          : 'Correo corregido. La tarjeta se enviará cuando se pague.',
        'success'
      )
      onClose()
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo corregir el correo', 'error')
    }
  }

  return (
    <Dialog open onClose={corregir.isPending ? undefined : onClose} maxWidth='xs' fullWidth>
      <DialogTitle>Corregir el correo</DialogTitle>

      <DialogContent>
        <Alert severity='warning' sx={{ mb: 4 }}>
          La gift card se le <strong>reenvía al correo nuevo</strong>. El anterior deja de recibirla, pero si ya le
          llegó, esa copia sigue sirviendo: el código es el mismo.
        </Alert>

        <Typography variant='body2' color='text.secondary' sx={{ mb: 3 }}>
          Correo actual: <strong>{giftCard.email || '—'}</strong>
        </Typography>

        <CustomTextField
          fullWidth
          label='Correo correcto'
          value={email}
          error={(!!email && correoMal) || mismoCorreo}
          helperText={mismoCorreo ? 'Es el mismo de ahora: usá "Reenviar"' : undefined}
          onChange={e => setEmail(e.target.value)}
          sx={{ mb: 4 }}
        />

        <CustomTextField
          fullWidth
          multiline
          rows={2}
          label='Motivo'
          placeholder='El cajero tipeó mal el correo'
          value={nota}
          error={!nota.trim()}
          helperText={!nota.trim() ? 'Obligatorio: queda registrado quién lo cambió y por qué' : undefined}
          onChange={e => setNota(e.target.value)}
        />
      </DialogContent>

      <DialogActions sx={{ p: 2, gap: 1 }}>
        <Button onClick={onClose} variant='outlined' disabled={corregir.isPending} fullWidth>
          Cancelar
        </Button>
        <Button
          onClick={confirmar}
          variant='contained'
          fullWidth
          disabled={corregir.isPending || correoMal || mismoCorreo || !nota.trim()}
          startIcon={corregir.isPending ? <CircularProgress size={16} color='inherit' /> : <i className='tabler-send' />}
        >
          {corregir.isPending ? 'Enviando...' : 'Corregir y reenviar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default FixGiftCardEmailDialog
