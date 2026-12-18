'use client'

// Vender una gift card en la tienda (doc 18 §2).
//
// Cómo funciona desde el 11/12/2026, que es lo que cambió todo:
//
//   - El monto no se escribe: se elige un TIPO del catálogo, y el tipo decide
//     cuánto vale (fijo) o entre cuánto y cuánto (libre).
//   - La tarjeta se entrega por CORREO y por WHATSAPP. El personal nunca ve
//     el código —ni el admin, ni quien la vendió—, así que no hay nada que
//     mostrar, imprimir ni dictar. Por eso el correo y el celular son
//     obligatorios y se piden dos veces: si se tipea mal uno, la tarjeta le
//     llega a otra persona y solo ADMIN/SUPERVISOR pueden corregirlo.
//
// Dos caminos según el medio de pago:
//   efectivo / tarjeta -> queda activa en el acto y el correo sale solo
//   QR                 -> espera el pago; el back no avisa, hay que
//                         preguntarle, y recién al pagarse se manda el correo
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
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import InputAdornment from '@mui/material/InputAdornment'

import CustomTextField from '@core/components/mui/TextField'
import { useAppSettings } from '@/hooks/useAppSettings'
import { useGiftCard, useGiftCardQr, useSellGiftCard, useCancelGiftCard } from '@/hooks/useGiftCards'
import { useGiftCardTypes } from '@/hooks/useGiftCardTypes'
import { useVerificarNit } from '@/hooks/useSales'
import FacturaPrintMenu from '@/components/facturas/FacturaPrintMenu'
import { CODIGO_CI, CODIGO_NIT, TIPOS_DOCUMENTO_IDENTIDAD } from '@/data/siat/tiposDocumentoIdentidad'
import { telefonoParaMostrar, telefonoValido } from './telefono'
import WhatsappGiftCardButton from './WhatsappGiftCardButton'
import type { GiftCard } from '@/types/api/giftCards'
import type { GiftCardType } from '@/types/api/giftCardTypes'

type Props = {
  open: boolean
  onClose: () => void
  showMessage: (message: string, severity: 'success' | 'error') => void
}

const money = (valor: string | number | null | undefined) => `Bs ${Number(valor ?? 0).toFixed(2)}`

const esCorreo = (valor: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim())

// Lo que la tienda regala encima de lo que el cliente paga
const bonoDelTipo = (tipo: GiftCardType) => {
  if (tipo.bonusMin && tipo.bonusMax) return `Bono sorpresa de ${money(tipo.bonusMin)} a ${money(tipo.bonusMax)}`

  if (tipo.bonusAmount && Number(tipo.bonusAmount) > 0) return `+${money(tipo.bonusAmount)} de regalo`

  return null
}

const SellGiftCardDialog = ({ open, onClose, showMessage }: Props) => {
  const { data: settings } = useAppSettings()

  // Los que se venden HOY en la tienda. Va `onSale` y no `active`: con
  // `active` aparecerían también los programados para más adelante y los que
  // ya terminaron su temporada, y venderlos da 409
  const { data: tipos, isLoading: cargandoTipos } = useGiftCardTypes({ onSale: true, channel: 'in_store' }, open)

  const vender = useSellGiftCard()
  const generarQr = useGiftCardQr()
  const descartar = useCancelGiftCard()
  const verificarNit = useVerificarNit()

  const [typeId, setTypeId] = useState<number | ''>('')
  const [monto, setMonto] = useState('')
  const [medio, setMedio] = useState<'cash' | 'card' | 'qr'>('cash')

  const [ci, setCi] = useState('')
  const [nombre, setNombre] = useState('')
  const [tipoDocumento, setTipoDocumento] = useState(CODIGO_CI)

  const [email, setEmail] = useState('')
  const [emailOtraVez, setEmailOtraVez] = useState('')

  const [celular, setCelular] = useState('')
  const [celularOtraVez, setCelularOtraVez] = useState('')

  const [para, setPara] = useState('')
  const [deParteDe, setDeParteDe] = useState('')
  const [mensaje, setMensaje] = useState('')

  // El NIT se verifica en el SIN antes de vender: cada gift card se factura
  // sola al cobrarse, y con un NIT que no existe esa factura no sale
  const [nitEstado, setNitEstado] = useState<'idle' | 'valid' | 'invalid'>('idle')
  const [nitMensaje, setNitMensaje] = useState('')

  // El error va también DENTRO del diálogo: el snackbar queda detrás de lo que
  // el cajero está mirando y se va en cuatro segundos. Los motivos típicos
  // (sin caja abierta, venta apagada) necesitan quedarse en pantalla
  const [error, setError] = useState('')

  const [vendida, setVendida] = useState<GiftCard | null>(null)
  const [qr, setQr] = useState<string | null>(null)

  // Se pregunta por ella cada 3 s por dos motivos: mientras espera el pago del
  // QR (el banco le avisa al back, no a esta pantalla) y mientras aparece la
  // factura de emisión, que el back emite en paralelo a la venta
  const [yaEstaTodo, setYaEstaTodo] = useState(false)

  const { data: alDia } = useGiftCard(vendida?.id ?? null, !!vendida && !yaEstaTodo)

  const actual = alDia || vendida

  useEffect(() => {
    if (alDia?.status === 'active' && alDia.factura) setYaEstaTodo(true)
  }, [alDia])

  // Plazo para pagarla (doc 18 §2.4): pasado `paymentExpiresAt` ya no se puede
  // pagar ni generar otro QR. Se cuenta acá también, para no depender de que
  // el back la haya marcado `paymentExpired` en la última consulta
  const [ahora, setAhora] = useState(() => Date.now())
  const esperandoPago = actual?.status === 'pending_payment'

  useEffect(() => {
    if (!esperandoPago) return

    const intervalo = setInterval(() => setAhora(Date.now()), 1000)

    return () => clearInterval(intervalo)
  }, [esperandoPago])

  const vencePagoEn = actual?.paymentExpiresAt ? new Date(actual.paymentExpiresAt).getTime() - ahora : null
  const pagoVencido = !!actual?.paymentExpired || (vencePagoEn !== null && vencePagoEn <= 0)
  const qrVencido = !!actual?.qrExpiresAt && new Date(actual.qrExpiresAt).getTime() <= ahora

  const cuentaRegresiva = (ms: number) => {
    const segundos = Math.max(0, Math.floor(ms / 1000))

    return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
  }

  // Se limpia al abrir Y al cerrar (ver el historial: limpiar solo al abrir
  // dejaba la gift card vendida en el estado y "Listo" no parecía hacer nada)
  useEffect(() => {
    setTypeId('')
    setMonto('')
    setMedio('cash')
    setCi('')
    setNombre('')
    setTipoDocumento(CODIGO_CI)
    setEmail('')
    setEmailOtraVez('')
    setCelular('')
    setCelularOtraVez('')
    setPara('')
    setDeParteDe('')
    setMensaje('')
    setNitEstado('idle')
    setNitMensaje('')
    setError('')
    setVendida(null)
    setQr(null)
    setYaEstaTodo(false)
  }, [open])

  const tipo = useMemo(() => tipos?.find(t => t.id === typeId) || null, [tipos, typeId])

  const montoLibre = !!tipo && !tipo.fixedAmount
  const montoNum = parseFloat(monto.replace(',', '.'))

  const minimo = Number(tipo?.minAmount ?? 0)
  const maximo = tipo?.maxAmount ? Number(tipo.maxAmount) : null

  const montoError =
    montoLibre && (!monto.trim() || isNaN(montoNum) || montoNum < minimo || (maximo !== null && montoNum > maximo))

  // Lo que el cliente paga y lo que la tarjeta va a valer
  const aCobrar = tipo?.fixedAmount ? Number(tipo.fixedAmount) : isNaN(montoNum) ? 0 : montoNum

  const soloNumeros = tipoDocumento === CODIGO_CI || tipoDocumento === CODIGO_NIT
  const esNit = tipoDocumento === CODIGO_NIT

  const documentoMalEscrito = useMemo(() => {
    if (!ci.trim()) return false

    return soloNumeros && !/^\d+$/.test(ci)
  }, [ci, soloNumeros])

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
            const mensajeSin = respuesta.mensajesList[0]?.descripcion

            if (data.success && respuesta.transaccion) {
              setNitEstado('valid')
              setNitMensaje(mensajeSin || 'NIT válido')
            } else {
              setNitEstado('invalid')
              setNitMensaje(mensajeSin || 'NIT no válido')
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

  const correoMal = !esCorreo(email)
  const correosDistintos = !!emailOtraVez && email.trim().toLowerCase() !== emailOtraVez.trim().toLowerCase()

  const celularMal = !telefonoValido(celular)
  const celularesDistintos = !!celularOtraVez && celular.trim() !== celularOtraVez.trim()

  const puedeVender =
    !!tipo &&
    !tipo.soldOut &&
    !montoError &&
    !!ci.trim() &&
    !!nombre.trim() &&
    !documentoMalEscrito &&
    (!esNit || nitEstado === 'valid') &&
    !correoMal &&
    !!emailOtraVez.trim() &&
    !correosDistintos &&
    !celularMal &&
    !!celularOtraVez.trim() &&
    !celularesDistintos

  const confirmar = async () => {
    if (!tipo) return

    try {
      setError('')

      const creada = await vender.mutateAsync({
        typeId: tipo.id,

        // En un tipo de monto fijo el back rechaza que se mande un monto
        ...(montoLibre ? { amount: montoNum } : {}),
        payment_type: medio,
        billing: {
          ci: ci.trim(),
          name: nombre.trim(),
          codigoTipoDocumentoIdentidad: tipoDocumento
        },
        email: email.trim(),
        phone: celular.trim(),
        ...(para.trim() ? { recipientName: para.trim() } : {}),
        ...(deParteDe.trim() ? { senderName: deParteDe.trim() } : {}),
        ...(mensaje.trim() ? { message: mensaje.trim() } : {})
      })

      setVendida(creada)

      if (medio === 'qr') {
        // Sin glosa: el back pone siempre "GIFT CARD MONERO" (17/12)
        const respuesta = await generarQr.mutateAsync({ id: creada.id })

        setQr((respuesta as any)?.qr || null)
      }
    } catch (e: any) {
      const mensajeError = e?.response?.data?.message || 'No se pudo vender la gift card'

      setError(mensajeError)
      showMessage(mensajeError, 'error')
    }
  }

  const descartarla = async () => {
    if (!actual) return

    try {
      await descartar.mutateAsync(actual.id)
      showMessage('Gift card descartada', 'success')
      onClose()
    } catch (e: any) {
      showMessage(e?.response?.data?.message || 'No se pudo descartar', 'error')
    }
  }

  const otroQr = async () => {
    if (!actual) return

    try {
      const respuesta = await generarQr.mutateAsync({ id: actual.id })

      setQr((respuesta as any)?.qr || null)
    } catch (e: any) {
      showMessage(e?.response?.data?.message || 'No se pudo generar otro QR', 'error')
    }
  }

  // --- Ya vendida y cobrada.
  //
  // No hay código que mostrar: el personal no lo ve y el cliente lo recibe por
  // correo. Lo único que el cajero tiene que saber es a qué dirección salió
  if (actual && actual.status === 'active') {
    return (
      <Dialog open={open} onClose={onClose} maxWidth='xs' fullWidth>
        <DialogTitle>Gift card vendida</DialogTitle>
        <DialogContent>
          <Alert severity='success' sx={{ mb: 3 }}>
            Cobrada {money(actual.amount)}. Le enviamos la gift card a <strong>{actual.email || email}</strong>.
          </Alert>

          <Typography variant='body2' color='text.secondary'>
            Decile al cliente que la busque en su correo (y en spam, por las dudas). Si no le llegó, desde el detalle de
            la gift card se puede <strong>reenviar</strong>.
          </Typography>

          <Box className='flex flex-wrap items-center justify-between gap-2' sx={{ mt: 2 }}>
            <Typography variant='body2' color='text.secondary'>
              Celular: <strong>{telefonoParaMostrar(actual.phone || celular)}</strong>
            </Typography>

            <WhatsappGiftCardButton giftCard={actual} onMessage={showMessage} />
          </Box>

          {Number(actual.bonusAmount ?? 0) > 0 && (
            <Typography variant='body2' sx={{ mt: 2 }}>
              Con el bono, la tarjeta vale <strong>{money(actual.value ?? actual.amount)}</strong>.
            </Typography>
          )}

          <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 2 }}>
            {actual.expiresAt
              ? `Vence el ${new Date(new Date(actual.expiresAt).getTime() - 1).toLocaleDateString('es-BO')}.`
              : 'No vence.'}
          </Typography>

          {/* La factura se emite en paralelo a la venta: aparece acá sola, sin
              cerrar la ventana */}
          <Box
            className='flex flex-wrap items-center justify-between gap-2'
            sx={{ mt: 3, pt: 3, borderTop: 1, borderColor: 'divider' }}
          >
            {actual.factura ? (
              <>
                <Typography variant='body2'>
                  Factura N° <strong>{actual.factura.numeroFactura}</strong>
                </Typography>
                <FacturaPrintMenu factura={actual.factura} label='Imprimir factura' onMessage={showMessage} />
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
          {pagoVencido ? (
            <Alert severity='error' sx={{ textAlign: 'left' }}>
              El tiempo para pagar terminó y la gift card quedó sin efecto. Si el cliente todavía la quiere, hay que
              venderla de nuevo.
            </Alert>
          ) : qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`data:image/png;base64,${qr}`} alt='QR de la gift card' style={{ maxWidth: 260 }} />
          ) : (
            <CircularProgress sx={{ my: 4 }} />
          )}

          <Typography variant='h6' fontWeight='bold' sx={{ mt: 2 }}>
            {money(actual.amount)}
          </Typography>

          {!pagoVencido && (
            <>
              {vencePagoEn !== null && (
                <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
                  Tiempo para pagar: <strong>{cuentaRegresiva(vencePagoEn)}</strong>
                </Typography>
              )}

              <Alert severity='info' sx={{ mt: 3, textAlign: 'left' }}>
                Cuando el banco confirme el pago, la gift card se le envía sola a{' '}
                <strong>{actual.email || email}</strong>. No cierre esta ventana hasta entonces.
              </Alert>

              {qrVencido && (
                <Alert severity='warning' sx={{ mt: 2, textAlign: 'left' }}>
                  El QR venció sin pagarse. Genere otro o descarte la gift card.
                </Alert>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1, flexWrap: 'wrap' }}>
          {pagoVencido ? (

            // Ya no se puede pagar ni descartar (canCancel: false): solo salir.
            // Deja de aparecer en el listado sola
            <Button onClick={onClose} variant='contained' fullWidth>
              Cerrar
            </Button>
          ) : (
            <>
              <Button onClick={otroQr} disabled={generarQr.isPending} fullWidth variant='outlined'>
                {generarQr.isPending ? 'Generando...' : 'Generar otro QR'}
              </Button>

              {/* Si el cliente se va sin pagar conviene descartarla: su QR vivo
                  traba el cierre de la caja (si no, vence sola al pasar el plazo) */}
              {actual.canCancel && (
                <Button onClick={descartarla} color='error' disabled={descartar.isPending} fullWidth>
                  {descartar.isPending ? 'Descartando...' : 'El cliente no pagó: descartar'}
                </Button>
              )}
            </>
          )}
        </DialogActions>
      </Dialog>
    )
  }

  // --- El formulario
  return (
    <Dialog open={open} onClose={vender.isPending ? undefined : onClose} maxWidth='sm' fullWidth>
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

        {!cargandoTipos && !tipos?.length && (
          <Alert severity='warning' sx={{ mb: 3 }}>
            No hay ningún tipo de gift card para vender en la tienda. Un administrador tiene que crear uno en{' '}
            <strong>Tipos de gift card</strong>.
          </Alert>
        )}

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4, mt: 1 }}>
          <CustomTextField
            select
            fullWidth
            label='Tipo de gift card'
            value={typeId}
            disabled={cargandoTipos || !tipos?.length}
            helperText={cargandoTipos ? 'Cargando...' : 'El tipo define cuánto vale la tarjeta'}
            onChange={e => {
              setTypeId(Number(e.target.value))
              setMonto('')
            }}
          >
            {(tipos || []).map(t => (
              <MenuItem key={t.id} value={t.id} disabled={t.soldOut}>
                {t.name}
                {t.fixedAmount ? ` · ${money(t.fixedAmount)}` : ' · monto a elección'}
                {t.soldOut ? ' · AGOTADO' : ''}
              </MenuItem>
            ))}
          </CustomTextField>

          {tipo && (
            <Box className='flex flex-wrap items-center gap-2'>
              {bonoDelTipo(tipo) && <Chip label={bonoDelTipo(tipo)} size='small' color='success' variant='tonal' />}
              {tipo.remaining !== null && <Chip label={`Quedan ${tipo.remaining}`} size='small' variant='tonal' />}
              {tipo.description && (
                <Typography variant='caption' color='text.secondary'>
                  {tipo.description}
                </Typography>
              )}
            </Box>
          )}

          {montoLibre && (
            <CustomTextField
              fullWidth
              label='Monto'
              value={monto}
              error={!!monto && montoError}
              helperText={maximo !== null ? `Entre ${money(minimo)} y ${money(maximo)}` : `Mínimo ${money(minimo)}`}
              onChange={e => setMonto(e.target.value.replace(/[^0-9.,]/g, ''))}
              InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
            />
          )}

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
            A DÓNDE SE ENVÍA
          </Typography>

          <Alert severity='info'>
            La gift card se entrega <strong>por correo y por WhatsApp</strong>: no hay código para imprimir ni dictar.
            Revisá los dos datos con el cliente antes de cobrar.
          </Alert>

          <CustomTextField
            fullWidth
            label='Correo del cliente'
            value={email}
            error={!!email && correoMal}
            helperText={!!email && correoMal ? 'Revisá la dirección' : undefined}
            onChange={e => setEmail(e.target.value)}
          />

          <CustomTextField
            fullWidth
            label='Repetir el correo'
            value={emailOtraVez}
            error={correosDistintos}
            helperText={correosDistintos ? 'No coinciden' : 'Se pide dos veces a propósito'}
            onChange={e => setEmailOtraVez(e.target.value)}

            // Pegar el primero saltearía justamente lo que se está evitando
            onPaste={e => e.preventDefault()}
          />

          {/* El celular también es obligatorio desde el 15/12: es por donde se
              le manda la tarjeta por WhatsApp */}
          <CustomTextField
            fullWidth
            label='Celular del cliente'
            placeholder='70012345'
            value={celular}
            error={!!celular && celularMal}
            helperText={
              !!celular && celularMal
                ? 'Un celular boliviano tiene 8 dígitos y empieza con 6 o 7. De otro país, con "+" adelante.'
                : 'Para mandarle la tarjeta por WhatsApp'
            }
            onChange={e => setCelular(e.target.value)}
            InputProps={{ startAdornment: <InputAdornment position='start'>+591</InputAdornment> }}
          />

          <CustomTextField
            fullWidth
            label='Repetir el celular'
            value={celularOtraVez}
            error={celularesDistintos}
            helperText={celularesDistintos ? 'No coinciden' : 'Se pide dos veces a propósito'}
            onChange={e => setCelularOtraVez(e.target.value)}
            onPaste={e => e.preventDefault()}
            InputProps={{ startAdornment: <InputAdornment position='start'>+591</InputAdornment> }}
          />

          <Divider />

          <Typography variant='caption' color='text.secondary'>
            ES UN REGALO (OPCIONAL)
          </Typography>

          <Box className='flex flex-wrap gap-4'>
            <CustomTextField
              label='Para'
              placeholder='María'
              value={para}
              inputProps={{ maxLength: 60 }}
              helperText='El correo la saluda a ella'
              onChange={e => setPara(e.target.value)}
              className='max-sm:is-full sm:is-[220px]'
            />
            <CustomTextField
              label='De parte de'
              placeholder='Juan'
              value={deParteDe}
              inputProps={{ maxLength: 60 }}
              onChange={e => setDeParteDe(e.target.value)}
              className='max-sm:is-full sm:is-[220px]'
            />
          </Box>

          <CustomTextField
            fullWidth
            multiline
            rows={2}
            label='Mensaje'
            placeholder='¡Feliz cumpleaños!'
            value={mensaje}
            inputProps={{ maxLength: 150 }}
            helperText={`Se dibuja en la tarjeta · ${mensaje.length}/150`}
            onChange={e => setMensaje(e.target.value)}
          />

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
            {TIPOS_DOCUMENTO_IDENTIDAD.map(t => (
              <MenuItem key={t.codigoClasificador} value={t.codigoClasificador}>
                {t.descripcion}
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
          {vender.isPending ? 'Vendiendo...' : aCobrar > 0 ? `Cobrar ${money(aCobrar)}` : 'Vender'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default SellGiftCardDialog
