'use client'

// Corregir el correo o el celular de una gift card (doc 18 §12 y §13).
//
// Son el mismo trámite con otro campo, así que es un solo diálogo: cambiar el
// dato y, si la gift card ya está activa, reenviarle la tarjeta.
//
// Solo ADMIN/SUPERVISOR, y con nota obligatoria: si el personal de caja
// pudiera cambiar a dónde se manda, podría mandársela a sí mismo. Por eso el
// cambio queda registrado con quién, cuándo y por qué.

import { useEffect, useState } from 'react'

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import InputAdornment from '@mui/material/InputAdornment'
import Typography from '@mui/material/Typography'

import CustomTextField from '@core/components/mui/TextField'
import { useUpdateGiftCardEmail, useUpdateGiftCardPhone } from '@/hooks/useGiftCards'
import { telefonoParaMostrar, telefonoValido } from './telefono'
import type { GiftCard } from '@/types/api/giftCards'

export type CampoDeContacto = 'email' | 'celular'

type Props = {
  giftCard: GiftCard | null
  campo: CampoDeContacto
  onClose: () => void
  showMessage: (mensaje: string, severidad: 'success' | 'error') => void
}

const esCorreo = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim())

const FixGiftCardContactDialog = ({ giftCard, campo, onClose, showMessage }: Props) => {
  const corregirCorreo = useUpdateGiftCardEmail()
  const corregirCelular = useUpdateGiftCardPhone()

  const [valor, setValor] = useState('')
  const [nota, setNota] = useState('')

  useEffect(() => {
    setValor('')
    setNota('')
  }, [giftCard, campo])

  if (!giftCard) return null

  const esCelular = campo === 'celular'

  const corregir = esCelular ? corregirCelular : corregirCorreo
  const actual = esCelular ? giftCard.phone : giftCard.email

  const malEscrito = esCelular ? !telefonoValido(valor) : !esCorreo(valor)

  // El back responde 400 si es el mismo: ahí lo que corresponde es reenviar
  const mismoDeAhora = !!actual && valor.trim().toLowerCase() === actual.toLowerCase()

  const confirmar = async () => {
    try {
      if (esCelular) {
        await corregirCelular.mutateAsync({ id: giftCard.id, data: { phone: valor.trim(), note: nota.trim() } })
        showMessage('Celular corregido', 'success')
      } else {
        const respuesta = await corregirCorreo.mutateAsync({
          id: giftCard.id,
          data: { email: valor.trim(), note: nota.trim() }
        })

        showMessage(
          respuesta.sentTo
            ? `Gift card reenviada a ${respuesta.sentTo}`
            : 'Correo corregido. La tarjeta se enviará cuando se pague.',
          'success'
        )
      }

      onClose()
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo guardar el cambio', 'error')
    }
  }

  return (
    <Dialog open onClose={corregir.isPending ? undefined : onClose} maxWidth='xs' fullWidth>
      <DialogTitle>{esCelular ? 'Corregir el celular' : 'Corregir el correo'}</DialogTitle>

      <DialogContent>
        <Alert severity='warning' sx={{ mb: 4 }}>
          {esCelular ? (
            <>
              La tarjeta se le va a mandar por WhatsApp a <strong>este número nuevo</strong>. Si ya se la mandaste al
              anterior, esa copia sigue sirviendo: el código es el mismo.
            </>
          ) : (
            <>
              La gift card se le <strong>reenvía al correo nuevo</strong>. El anterior deja de recibirla, pero si ya
              le llegó, esa copia sigue sirviendo: el código es el mismo.
            </>
          )}
        </Alert>

        <Typography variant='body2' color='text.secondary' sx={{ mb: 3 }}>
          {esCelular ? 'Celular actual: ' : 'Correo actual: '}
          <strong>{esCelular ? telefonoParaMostrar(giftCard.phone) : giftCard.email || '—'}</strong>
          {esCelular && !giftCard.phone && ' (vendida antes de que se pidiera el celular)'}
        </Typography>

        <CustomTextField
          fullWidth
          label={esCelular ? 'Celular correcto' : 'Correo correcto'}
          placeholder={esCelular ? '70012345' : undefined}
          value={valor}
          error={(!!valor && malEscrito) || mismoDeAhora}
          helperText={
            mismoDeAhora
              ? esCelular
                ? 'Es el mismo de ahora'
                : 'Es el mismo de ahora: usá "Reenviar"'
              : !!valor && malEscrito && esCelular
                ? 'Un celular boliviano tiene 8 dígitos y empieza con 6 o 7. De otro país, con "+" adelante.'
                : undefined
          }
          onChange={e => setValor(e.target.value)}
          InputProps={esCelular ? { startAdornment: <InputAdornment position='start'>+591</InputAdornment> } : undefined}
          sx={{ mb: 4 }}
        />

        <CustomTextField
          fullWidth
          multiline
          rows={2}
          label='Motivo'
          placeholder={esCelular ? 'El cajero tipeó mal el celular' : 'El cajero tipeó mal el correo'}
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
          disabled={corregir.isPending || malEscrito || mismoDeAhora || !nota.trim()}
          startIcon={corregir.isPending ? <CircularProgress size={16} color='inherit' /> : <i className='tabler-send' />}
        >
          {corregir.isPending ? 'Guardando...' : esCelular ? 'Corregir celular' : 'Corregir y reenviar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default FixGiftCardContactDialog
