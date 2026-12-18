'use client'

// Cobrar una venta con varios medios a la vez (doc 19 §5).
//
// Hasta el 01/12/2026 una venta se cobraba con UN medio, elegido al crearla.
// Ahora la venta se crea primero y después se reparte el cobro: el cliente
// paga una parte en efectivo, otra con tarjeta, otra por QR, y puede usar
// una gift card. El reparto tiene que sumar exactamente lo que falta cobrar
// —el back lo valida igual—, así que lo importante acá es el **Restante**: el
// cajero va llenando y el botón se habilita cuando llega a cero.
//
// La gift card se descuenta primero porque no es plata que entra a la caja:
// ya entró cuando se vendió la gift card. Lo que queda después es lo que se
// reparte entre los medios.

import { useEffect, useMemo, useState } from 'react'

import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import Divider from '@mui/material/Divider'
import InputAdornment from '@mui/material/InputAdornment'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import { useGiftCardLookup } from '@/hooks/useGiftCards'
import type { GiftCard } from '@/types/api/giftCards'

export type ParteDePago = { method: 'cash' | 'card' | 'qr'; amount: number }

type Props = {

  // Lo que falta cobrar: total menos el anticipo de un pedido, si lo hubo
  porCobrar: number
  isLoading?: boolean
  onCobrar: (partes: ParteDePago[], giftCard?: { code: string; amount: number }) => void

  // Lo que el cajero escaneó con el lector antes de llegar al cobro: se busca
  // solo, para no obligarlo a escanear de nuevo con el diálogo abierto
  codigoEscaneado?: string | null
}

const money = (valor: number) => `Bs ${valor.toFixed(2)}`

// Lo que el cajero escribe puede venir vacío o con coma
const aNumero = (texto: string) => {
  const valor = parseFloat(texto.replace(',', '.'))

  return isNaN(valor) ? 0 : valor
}

const MixedPaymentPanel = ({ porCobrar, isLoading, onCobrar, codigoEscaneado }: Props) => {
  const [efectivo, setEfectivo] = useState('')
  const [tarjeta, setTarjeta] = useState('')
  const [qr, setQr] = useState('')

  const [codigo, setCodigo] = useState('')
  const [giftCard, setGiftCard] = useState<GiftCard | null>(null)
  const [errorGiftCard, setErrorGiftCard] = useState('')

  // Lo que el cajero escaneó o tecleó, guardado tal cual: es lo que se manda
  // al cobrar. NO sirve el `code` que devuelve la búsqueda — al personal le
  // llega enmascarado (`GC-****-9QXM`) y con eso el cobro no se aplica
  const [codigoUsado, setCodigoUsado] = useState('')

  const buscarGiftCard = useGiftCardLookup()

  // La gift card cubre lo que alcance, hasta lo que falta cobrar
  const montoGiftCard = useMemo(() => {
    if (!giftCard) return 0

    return Math.min(Number(giftCard.available), porCobrar)
  }, [giftCard, porCobrar])

  const restoAReparter = Math.max(0, porCobrar - montoGiftCard)

  const partes = useMemo<ParteDePago[]>(
    () =>
      (
        [
          { method: 'cash' as const, amount: aNumero(efectivo) },
          { method: 'card' as const, amount: aNumero(tarjeta) },
          { method: 'qr' as const, amount: aNumero(qr) }
        ] satisfies ParteDePago[]
      ).filter(parte => parte.amount > 0),
    [efectivo, tarjeta, qr]
  )

  const repartido = partes.reduce((suma, parte) => suma + parte.amount, 0)

  // Con dos decimales: sumar strings del cajero deja restos de centavos
  const restante = Math.round((restoAReparter - repartido) * 100) / 100

  // Al quitar la gift card o cambiar el total, lo tecleado puede quedar de más
  useEffect(() => {
    setErrorGiftCard('')
  }, [giftCard])

  const buscar = async () => {
    if (!codigo.trim()) return

    setErrorGiftCard('')

    try {
      const encontrada = await buscarGiftCard.mutateAsync(codigo.trim())

      // El back deja buscar cualquiera; usarla es otra cosa
      if (encontrada.status !== 'active' || encontrada.expired || Number(encontrada.available) <= 0) {
        setGiftCard(null)
        setErrorGiftCard(
          encontrada.expired
            ? 'Esa gift card está vencida.'
            : encontrada.status === 'voided'
              ? 'Esa gift card está anulada.'
              : encontrada.status === 'pending_payment' && encontrada.paymentExpired
                ? 'Esa gift card venció sin pagarse: no vale nada.'
                : encontrada.status === 'pending_payment'
                  ? 'Esa gift card todavía no se pagó.'
                  : Number(encontrada.available) <= 0
                    ? 'Esa gift card no tiene saldo.'
                    : 'Esa gift card no se puede usar.'
        )

        return
      }

      setGiftCard(encontrada)
      setCodigoUsado(codigo.trim())
    } catch (error: any) {
      setGiftCard(null)
      setErrorGiftCard(error?.response?.data?.message || 'No se encontró esa gift card')
    }
  }

  // Con una tarjeta ya escaneada en el catálogo, el panel abre con ella
  // puesta: el cajero escaneó una vez y alcanza
  useEffect(() => {
    if (!codigoEscaneado || giftCard) return

    setCodigo(codigoEscaneado)
    buscarGiftCard.mutate(codigoEscaneado, {
      onSuccess: encontrada => {
        setGiftCard(encontrada)
        setCodigoUsado(codigoEscaneado)
      }
    })

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigoEscaneado])

  const quitarGiftCard = () => {
    setGiftCard(null)
    setCodigo('')
    setCodigoUsado('')
  }

  // Completa el que falta con lo que resta: el caso más común es "el resto en
  // efectivo" y escribirlo a mano invita a errores de centavos
  const completarCon = (set: (valor: string) => void, actual: string) => {
    const otros = repartido - aNumero(actual)

    set(Math.max(0, Math.round((restoAReparter - otros) * 100) / 100).toFixed(2))
  }

  const campo = (etiqueta: string, valor: string, set: (valor: string) => void, ayuda?: string) => (
    <Box className='flex items-center gap-2'>
      <CustomTextField
        fullWidth
        label={etiqueta}
        value={valor}
        placeholder='0.00'
        disabled={isLoading}
        helperText={ayuda}
        onChange={e => set(e.target.value.replace(/[^0-9.,]/g, ''))}
        InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
      />
      <Button size='small' disabled={isLoading || restante <= 0} onClick={() => completarCon(set, valor)}>
        Resto
      </Button>
    </Box>
  )

  return (
    <Box>
      <Box className='flex items-center justify-between' sx={{ mb: 2 }}>
        <Typography variant='body2' color='text.secondary'>
          Por cobrar
        </Typography>
        <Typography variant='h6' fontWeight='bold'>
          {money(porCobrar)}
        </Typography>
      </Box>

      {/* La gift card no es plata que entra a la caja: ya entró cuando se
          vendió. Por eso baja lo que hay que repartir entre los medios */}
      <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 1 }}>
        GIFT CARD (opcional)
      </Typography>

      {giftCard ? (
        <Alert
          severity='success'
          sx={{ mb: 3 }}
          action={
            <Button size='small' color='inherit' disabled={isLoading} onClick={quitarGiftCard}>
              Quitar
            </Button>
          }
        >
          {giftCard.maskedCode || giftCard.code} · saldo {money(Number(giftCard.available))} · se usan{' '}
          <strong>{money(montoGiftCard)}</strong>
        </Alert>
      ) : (
        <Box className='flex items-start gap-2' sx={{ mb: 3 }}>
          <CustomTextField
            fullWidth
            label='QR o código'
            placeholder='Escaneá el QR o escribí GC-7K3P-9QXM'
            value={codigo}
            disabled={isLoading}
            error={!!errorGiftCard}
            helperText={errorGiftCard || 'El lector pega el enlace del QR: no hace falta tocarlo'}
            onChange={e => setCodigo(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') buscar()
            }}
          />
          <Button
            variant='outlined'
            disabled={isLoading || !codigo.trim() || buscarGiftCard.isPending}
            onClick={buscar}
            sx={{ mt: 0.5 }}
            startIcon={buscarGiftCard.isPending ? <CircularProgress size={16} /> : <i className='tabler-search' />}
          >
            Buscar
          </Button>
        </Box>
      )}

      <Divider sx={{ mb: 3 }} />

      <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 1 }}>
        CÓMO PAGA {montoGiftCard > 0 && `EL RESTO (${money(restoAReparter)})`}
      </Typography>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {campo('Efectivo', efectivo, setEfectivo)}
        {campo('Tarjeta', tarjeta, setTarjeta)}
        {campo('QR', qr, setQr, 'Se cobra generando el QR después')}
      </Box>

      <Box
        className='flex items-center justify-between'
        sx={{ mt: 3, p: 2, borderRadius: 1, bgcolor: restante === 0 ? 'success.lightOpacity' : 'action.hover' }}
      >
        <Typography variant='body2' fontWeight='medium'>
          Restante
        </Typography>
        <Typography variant='h6' fontWeight='bold' color={restante === 0 ? 'success.main' : 'error.main'}>
          {money(restante)}
        </Typography>
      </Box>

      {restante < 0 && (
        <Alert severity='warning' sx={{ mt: 2 }}>
          Lo repartido supera lo que hay que cobrar en {money(Math.abs(restante))}.
        </Alert>
      )}

      <Button
        fullWidth
        variant='contained'
        size='large'
        sx={{ mt: 3 }}
        disabled={isLoading || restante !== 0}
        startIcon={isLoading ? <CircularProgress size={18} color='inherit' /> : <i className='tabler-cash' />}
        onClick={() => onCobrar(partes, codigoUsado ? { code: codigoUsado, amount: montoGiftCard } : undefined)}
      >
        {isLoading ? 'Registrando...' : 'Cobrar'}
      </Button>
    </Box>
  )
}

export default MixedPaymentPanel
