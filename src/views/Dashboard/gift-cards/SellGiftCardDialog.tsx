'use client'

// Vender una gift card en la tienda (doc 18 §2).
//
// Tres caminos según el medio de pago:
//   efectivo / tarjeta  -> queda activa en el acto y la respuesta trae el
//                          CÓDIGO COMPLETO, que es lo único que el cliente
//                          se lleva: hay que mostrarlo grande
//   QR                  -> queda esperando el pago, sin código. Se genera el
//                          QR, se espera al banco (el back no avisa: hay que
//                          preguntarle) y recién ahí aparece el código
//
// El nombre del cliente es obligatorio porque cada gift card se factura sola
// al cobrarse, y sin nombre esa factura no saldría.

import { useEffect, useMemo, useState } from 'react'

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import Divider from '@mui/material/Divider'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import InputAdornment from '@mui/material/InputAdornment'

import CustomTextField from '@core/components/mui/TextField'
import { useAppSettings } from '@/hooks/useAppSettings'
import { useGiftCard, useGiftCardQr, useSellGiftCard, useCancelGiftCard } from '@/hooks/useGiftCards'
import { useVerificarNit } from '@/hooks/useSales'
import FacturaPrintMenu from '@/components/facturas/FacturaPrintMenu'
import { CODIGO_CI, CODIGO_NIT, TIPOS_DOCUMENTO_IDENTIDAD } from '@/data/siat/tiposDocumentoIdentidad'
import type { GiftCard } from '@/types/api/giftCards'

type Props = {
  open: boolean
  onClose: () => void
  showMessage: (message: string, severity: 'success' | 'error') => void
}

const money = (valor: string | number) => `Bs ${Number(valor ?? 0).toFixed(2)}`

const SellGiftCardDialog = ({ open, onClose, showMessage }: Props) => {
  const { data: settings } = useAppSettings()

  const vender = useSellGiftCard()
  const generarQr = useGiftCardQr()
  const descartar = useCancelGiftCard()
  const verificarNit = useVerificarNit()

  const [monto, setMonto] = useState('')
  const [medio, setMedio] = useState<'cash' | 'card' | 'qr'>('cash')
  const [ci, setCi] = useState('')
  const [nombre, setNombre] = useState('')
  const [tipoDocumento, setTipoDocumento] = useState(CODIGO_CI)
  const [email, setEmail] = useState('')

  // El NIT se verifica en el SIN antes de vender: cada gift card se factura
  // sola al cobrarse, y con un NIT que no existe esa factura no sale
  const [nitEstado, setNitEstado] = useState<'idle' | 'valid' | 'invalid'>('idle')
  const [nitMensaje, setNitMensaje] = useState('')

  // El error va tambien DENTRO del dialogo: el snackbar queda detras de lo que
  // el cajero esta mirando y se va en cuatro segundos. Los motivos tipicos
  // (sin caja abierta, venta apagada) necesitan quedarse en pantalla
  const [error, setError] = useState('')

  // La gift card ya creada: con QR sigue esperando el pago
  const [vendida, setVendida] = useState<GiftCard | null>(null)
  const [qr, setQr] = useState<string | null>(null)

  // Se pregunta por ella cada 3 s por dos motivos: mientras espera el pago del
  // QR (el banco le avisa al back, no a esta pantalla) y mientras aparece la
  // factura de emisión, que el back emite en paralelo a la venta y llega unos
  // segundos después. Cuando ya está cobrada Y facturada, no hay nada más que
  // esperar
  const [yaEstaTodo, setYaEstaTodo] = useState(false)

  const { data: alDia } = useGiftCard(vendida?.id ?? null, !!vendida && !yaEstaTodo)

  const actual = alDia || vendida

  useEffect(() => {
    if (alDia?.status === 'active' && alDia.factura) setYaEstaTodo(true)
  }, [alDia])

  useEffect(() => {
    setMonto('')
    setMedio('cash')
    setCi('')
    setNombre('')
    setTipoDocumento(CODIGO_CI)
    setEmail('')
    setNitEstado('idle')
    setNitMensaje('')
    setError('')
    setVendida(null)
    setQr(null)
    setYaEstaTodo(false)
  }, [open])

  const minimo = Number(settings?.giftCardMinAmount ?? 0)
  const montoNum = parseFloat(monto.replace(',', '.'))

  const montoError = !monto.trim() || isNaN(montoNum) || montoNum < minimo

  // El CI y el NIT solo aceptan numeros
  const soloNumeros = tipoDocumento === CODIGO_CI || tipoDocumento === CODIGO_NIT
  const esNit = tipoDocumento === CODIGO_NIT

  const documentoMalEscrito = useMemo(() => {
    if (!ci.trim()) return false

    return soloNumeros && !/^\d+$/.test(ci)
  }, [ci, soloNumeros])

  // Se verifica mientras escribe, con una espera para no pegarle al SIN en
  // cada tecla. Igual que en el cobro de una venta
  useEffect(() => {
    if (!esNit || ci.length < 5 || !/^\d+$/.test(ci)) {
      setNitEstado('idle')
      setNitMensaje('')

      return
    }

    setNitEstado('idle')

    const timer = setTimeout(() => {
      verificarNit.mutate(
        { nit: parseInt(ci, 10) },
        {
          onSuccess: data => {
            const respuesta = data.data.RespuestaVerificarNit
            const mensaje = respuesta.mensajesList[0]?.descripcion

            if (data.success && respuesta.transaccion) {
              setNitEstado('valid')
              setNitMensaje(mensaje || 'NIT válido')
            } else {
              setNitEstado('invalid')
              setNitMensaje(mensaje || 'NIT no válido')
            }
          },
          onError: () => {
            setNitEstado('invalid')
            setNitMensaje('No se pudo verificar el NIT')
          }
        }
      )
    }, 500)

    return () => clearTimeout(timer)

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ci, esNit])

  const puedeVender =
    !montoError && !!ci.trim() && !!nombre.trim() && !documentoMalEscrito && (!esNit || nitEstado === 'valid')

  const confirmar = async () => {
    try {
      setError('')

      const creada = await vender.mutateAsync({
        amount: montoNum,
        payment_type: medio,
        billing: {
          ci: ci.trim(),
          name: nombre.trim(),
          codigoTipoDocumentoIdentidad: tipoDocumento,
          ...(email.trim() ? { email: email.trim() } : {})
        }
      })

      setVendida(creada)

      if (medio === 'qr') {
        const respuesta = await generarQr.mutateAsync({ id: creada.id, gloss: `GIFT CARD ${creada.id} MONERO` })

        setQr((respuesta as any)?.qr || null)
      }
    } catch (e: any) {
      const mensaje = e?.response?.data?.message || 'No se pudo vender la gift card'

      setError(mensaje)
      showMessage(mensaje, 'error')
    }
  }

  const descartarla = async () => {
    if (!actual) return

    try {
      await descartar.mutateAsync(actual.id)
      showMessage('Gift card descartada', 'success')
      onClose()
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo descartar', 'error')
    }
  }

  const otroQr = async () => {
    if (!actual) return

    try {
      const respuesta = await generarQr.mutateAsync({ id: actual.id, gloss: `GIFT CARD ${actual.id} MONERO` })

      setQr((respuesta as any)?.qr || null)
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo generar otro QR', 'error')
    }
  }

  // --- Ya vendida y cobrada: lo único que importa es el código
  if (actual && actual.status === 'active') {
    return (
      <Dialog open={open} onClose={onClose} maxWidth='xs' fullWidth>
        <DialogTitle>Gift card vendida</DialogTitle>
        <DialogContent>
          <Alert severity='success' sx={{ mb: 3 }}>
            Cobrada {money(actual.amount)}. Entréguele este código al cliente: es lo único que necesita para usarla.
          </Alert>

          <Box sx={{ p: 3, textAlign: 'center', bgcolor: 'action.hover', borderRadius: 1 }}>
            <Typography variant='h4' fontWeight='bold' letterSpacing={2}>
              {actual.code}
            </Typography>
          </Box>

          <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 2 }}>
            {actual.expiresAt
              ? `Vence el ${new Date(new Date(actual.expiresAt).getTime() - 1).toLocaleDateString('es-BO')}.`
              : 'No vence.'}
          </Typography>

          {/* La factura se emite en paralelo a la venta: aparece acá sola, sin
              cerrar la ventana, para poder entregarla con el código */}
          <Box
            className='flex flex-wrap items-center justify-between gap-2'
            sx={{ mt: 3, pt: 3, borderTop: 1, borderColor: 'divider' }}
          >
            {actual.factura ? (
              <>
                <Typography variant='body2'>
                  Factura N° <strong>{actual.factura.numeroFactura}</strong>
                </Typography>
                <FacturaPrintMenu
                  factura={actual.factura}
                  label='Imprimir factura'
                  onMessage={showMessage}
                />
              </>
            ) : (
              <Typography variant='body2' color='text.secondary' className='flex items-center gap-2'>
                <CircularProgress size={14} />
                Emitiendo la factura...
              </Typography>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant='contained' onClick={onClose} fullWidth>
            Listo
          </Button>
        </DialogActions>
      </Dialog>
    )
  }

  // --- Esperando el pago del QR
  if (actual && actual.status === 'pending_payment') {
    return (
      <Dialog open={open} onClose={undefined} maxWidth='xs' fullWidth>
        <DialogTitle>Esperando el pago</DialogTitle>
        <DialogContent sx={{ textAlign: 'center' }}>
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`data:image/png;base64,${qr}`} alt='QR de la gift card' style={{ maxWidth: 260 }} />
          ) : (
            <CircularProgress sx={{ my: 4 }} />
          )}

          <Typography variant='h6' fontWeight='bold' sx={{ mt: 2 }}>
            {money(actual.amount)}
          </Typography>

          <Alert severity='info' sx={{ mt: 3, textAlign: 'left' }}>
            El código aparece recién cuando el banco confirma el pago. No cierre esta ventana hasta entonces.
          </Alert>

          {actual.paymentExpired && (
            <Alert severity='warning' sx={{ mt: 2, textAlign: 'left' }}>
              El QR venció sin pagarse. Genere otro o descarte la gift card.
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1, flexWrap: 'wrap' }}>
          <Button onClick={otroQr} disabled={generarQr.isPending} fullWidth variant='outlined'>
            {generarQr.isPending ? 'Generando...' : 'Generar otro QR'}
          </Button>

          {/* Si el cliente se va sin pagar hay que descartarla: su QR vivo
              traba el cierre de la caja */}
          {actual.canCancel && (
            <Button onClick={descartarla} color='error' disabled={descartar.isPending} fullWidth>
              {descartar.isPending ? 'Descartando...' : 'El cliente no pagó: descartar'}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    )
  }

  // --- El formulario
  return (
    <Dialog open={open} onClose={vender.isPending ? undefined : onClose} maxWidth='xs' fullWidth>
      <DialogTitle>Vender una gift card</DialogTitle>

      <DialogContent>
        {error && (
          <Alert severity='error' sx={{ mb: 3 }} onClose={() => setError('')}>
            {error}
          </Alert>
        )}

        {!settings?.giftCardsEnabled && (
          <Alert severity='warning' sx={{ mb: 3 }}>
            La venta de gift cards está apagada. Enciéndala en Configuración antes de vender.
          </Alert>
        )}

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4, mt: 1 }}>
          <CustomTextField
            fullWidth
            label='Monto'
            value={monto}
            error={!!monto && montoError}
            helperText={minimo > 0 ? `Mínimo ${money(minimo)}` : undefined}
            onChange={e => setMonto(e.target.value.replace(/[^0-9.,]/g, ''))}
            InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
          />

          <CustomTextField
            select
            fullWidth
            label='Cómo paga'
            value={medio}
            onChange={e => setMedio(e.target.value as 'cash' | 'card' | 'qr')}
          >
            <MenuItem value='cash'>Efectivo</MenuItem>
            <MenuItem value='card'>Tarjeta</MenuItem>
            <MenuItem value='qr'>QR</MenuItem>
          </CustomTextField>

          <Divider />

          <Typography variant='caption' color='text.secondary'>
            DATOS PARA LA FACTURA
          </Typography>

          <CustomTextField
            fullWidth
            select
            label='Tipo de documento'
            value={tipoDocumento}
            onChange={e => {
              setTipoDocumento(Number(e.target.value))

              // Cambiar de tipo invalida lo verificado: un CI y un NIT no se
              // escriben igual
              setCi('')
              setNitEstado('idle')
              setNitMensaje('')
            }}
          >
            {TIPOS_DOCUMENTO_IDENTIDAD.map(tipo => (
              <MenuItem key={tipo.codigoClasificador} value={tipo.codigoClasificador}>
                {tipo.descripcion}
              </MenuItem>
            ))}
          </CustomTextField>

          <CustomTextField
            fullWidth
            label={esNit ? 'NIT' : 'Documento'}
            value={ci}
            error={documentoMalEscrito || nitEstado === 'invalid'}
            helperText={
              documentoMalEscrito
                ? 'Solo números'
                : nitEstado === 'invalid'
                  ? `✗ ${nitMensaje}`
                  : nitEstado === 'valid'
                    ? `✓ ${nitMensaje}`
                    : esNit
                      ? 'Se verifica en el SIN antes de vender'
                      : undefined
            }
            onChange={e => setCi(soloNumeros ? e.target.value.replace(/\D/g, '') : e.target.value)}
            InputProps={{
              endAdornment: verificarNit.isPending ? (
                <InputAdornment position='end'>
                  <CircularProgress size={16} />
                </InputAdornment>
              ) : nitEstado === 'valid' ? (
                <InputAdornment position='end'>
                  <i className='tabler-circle-check' style={{ color: 'var(--mui-palette-success-main)' }} />
                </InputAdornment>
              ) : null
            }}
          />

          <CustomTextField
            fullWidth
            label='Nombre'
            value={nombre}
            error={!nombre.trim()}
            helperText={!nombre.trim() ? 'Obligatorio: la gift card se factura al venderse' : undefined}
            onChange={e => setNombre(e.target.value)}
          />

          <CustomTextField
            fullWidth
            label='Correo (opcional)'
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </Box>
      </DialogContent>

      <DialogActions sx={{ p: 2, gap: 1 }}>
        <Button onClick={onClose} variant='outlined' disabled={vender.isPending} fullWidth>
          Cancelar
        </Button>
        <Button
          onClick={confirmar}
          variant='contained'
          fullWidth
          disabled={!puedeVender || vender.isPending || !settings?.giftCardsEnabled}
          startIcon={vender.isPending ? <CircularProgress size={16} color='inherit' /> : <i className='tabler-gift' />}
        >
          {vender.isPending ? 'Vendiendo...' : 'Vender'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default SellGiftCardDialog
