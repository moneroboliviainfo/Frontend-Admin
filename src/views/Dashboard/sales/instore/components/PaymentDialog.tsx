import React, { useState, useMemo, useEffect } from 'react'

import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Button,
  Box,
  Paper,
  Card,
  CardContent,
  CircularProgress,
  LinearProgress,
  TextField,
  Alert,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  IconButton,
  InputAdornment,
  Divider
} from '@mui/material'
import Grid from '@mui/material/Grid2'

import type { Order, RepriceResponse, GenerateQRResponse, BillingInfo, KeptPrice } from '@/types/api/sales'
import { useSearchBilling, useVerificarNit } from '@/hooks/useSales'
import {
  CODIGO_CI,
  CODIGO_NIT,
  TIPOS_DOCUMENTO_IDENTIDAD,
  siglaDelDocumento
} from '@/data/siat/tiposDocumentoIdentidad'
import MixedPaymentPanel from './MixedPaymentPanel'
import type { ParteDePago } from './MixedPaymentPanel'

interface PaymentMethod {
  id: string
  name: string
  icon: string
  color: string
}

interface PaymentDialogProps {
  open: boolean
  orderData: Order | null
  repriceData: RepriceResponse | null
  selectedPayment: string
  timeRemaining: number
  timerProgress: number
  currentStep: string
  isLoading: boolean
  paymentMethods: PaymentMethod[]
  qrData: GenerateQRResponse | null // Datos del QR generado
  onClose: () => void
  onPaymentSelect: (paymentType: 'cash' | 'card' | 'qr') => void
  onConfirmPayment: () => void
  onCancelOrder: () => void
  isEditingOrder?: boolean

  // Cobrando la diferencia de una edición: la venta nueva ya existe y su
  // `totalPrice` es el total corregido, pero lo que hay que cobrar es solo la
  // diferencia. Cuando viene, manda sobre cualquier otro cálculo
  montoACobrar?: number | null

  // Cobrar repartiendo entre varios medios y/o con gift card (doc 19). El
  // flujo de un solo medio sigue igual: esto es una opción más
  onCobroCombinado?: (partes: ParteDePago[], giftCard?: { code: string; amount: number }) => void

  // Deshacer una corrección guardada sin cobrar. Solo se usa mientras se
  // cobra la diferencia: ahí "cancelar" no es cancelar la venta
  onCancelEdit?: () => void

  // La gift card que se escaneó en el catálogo, para no pedirla de nuevo
  codigoGiftCardEscaneado?: string | null

  // Solo en edicion: que precio se conserva de la venta original, por producto.
  // Sale de `edit-reprice`
  keptPrices?: KeptPrice[]
  editingOrderId?: number | null
  billing: BillingInfo
  onBillingChange: (billing: BillingInfo) => void
}

const PaymentDialog: React.FC<PaymentDialogProps> = ({
  open,
  orderData,
  repriceData,
  selectedPayment,
  timeRemaining,
  timerProgress,
  currentStep,
  isLoading,
  paymentMethods,
  qrData,
  onClose,
  onPaymentSelect,
  onConfirmPayment,
  onCancelOrder,
  isEditingOrder = false,
  montoACobrar = null,
  onCobroCombinado,
  onCancelEdit,
  codigoGiftCardEscaneado,
  keptPrices = [],
  editingOrderId = null,
  billing,
  onBillingChange
}) => {
  const [cashReceived, setCashReceived] = useState<string>('')
  const [searchCi, setSearchCi] = useState<string>('')
  const [showBillingResults, setShowBillingResults] = useState<boolean>(false)
  const [nitValidationStatus, setNitValidationStatus] = useState<'idle' | 'valid' | 'invalid'>('idle')
  const [nitValidationMessage, setNitValidationMessage] = useState<string>('')

  // Limpiar estados locales cuando se cierra el modal (excepto billing que se limpia en clearCart)
  useEffect(() => {
    if (!open) {
      setCashReceived('')
      setSearchCi('')
      setShowBillingResults(false)
      setNitValidationStatus('idle')
      setNitValidationMessage('')
    }
  }, [open])

  // Mutation para verificar NIT
  const verificarNitMutation = useVerificarNit()

  // La lista es fija (ver data/siat/tiposDocumentoIdentidad): antes se le
  // pedia al SIAT en cada apertura del cobro
  const tipoDocumentoNombre = siglaDelDocumento(billing.codigoTipoDocumentoIdentidad)

  // El CI y el NIT solo aceptan numeros; el NIT ademas se verifica en el SIN
  const requiresOnlyNumbers =
    billing.codigoTipoDocumentoIdentidad === CODIGO_CI || billing.codigoTipoDocumentoIdentidad === CODIGO_NIT

  const isNitSelected = billing.codigoTipoDocumentoIdentidad === CODIGO_NIT

  // Validar formato del CI/NIT
  const isCiFormatValid = useMemo(() => {
    if (!billing.ci.trim()) return true // Vacío es válido (se valida por separado)

    if (requiresOnlyNumbers) {
      return /^\d+$/.test(billing.ci)
    }

    return true // Otros documentos pueden tener letras
  }, [billing.ci, requiresOnlyNumbers])

  // Función para ejecutar búsqueda manual
  const handleSearchBilling = () => {
    if (billing.ci.length >= 5 && isCiFormatValid) {
      setSearchCi(billing.ci)
      setShowBillingResults(true)
    }
  }

  // Limpiar formulario cuando se borra el CI
  const handleCiChange = (value: string) => {
    // Si requiere solo números, filtrar letras
    const newValue = requiresOnlyNumbers ? value.replace(/\D/g, '') : value

    // Si se está borrando (el nuevo valor es más corto o vacío)
    if (newValue.length < billing.ci.length || newValue === '') {
      // Limpiar los otros campos del formulario
      onBillingChange({
        ci: newValue,
        name: '',
        phone: '',
        email: '',
        complemento: '',
        codigoTipoDocumentoIdentidad: billing.codigoTipoDocumentoIdentidad
      })
      setShowBillingResults(false)
      setSearchCi('')
    } else {
      onBillingChange({
        ...billing,
        ci: newValue
      })
    }
  }

  // Verificar NIT cuando cambia y es válido
  useEffect(() => {
    if (isNitSelected && billing.ci.length >= 5 && /^\d+$/.test(billing.ci)) {
      setNitValidationStatus('idle')

      const timer = setTimeout(() => {
        verificarNitMutation.mutate({ nit: parseInt(billing.ci) }, {
          onSuccess: data => {
            if (data.success && data.data.RespuestaVerificarNit.transaccion) {
              setNitValidationStatus('valid')
              setNitValidationMessage(data.data.RespuestaVerificarNit.mensajesList[0]?.descripcion || 'NIT válido')
            } else {
              setNitValidationStatus('invalid')
              setNitValidationMessage(data.data.RespuestaVerificarNit.mensajesList[0]?.descripcion || 'NIT no válido')
            }
          },
          onError: () => {
            setNitValidationStatus('invalid')
            setNitValidationMessage('Error al verificar NIT')
          }
        })
      }, 500)

      return () => clearTimeout(timer)
    } else {
      setNitValidationStatus('idle')
      setNitValidationMessage('')
    }
  }, [billing.ci, isNitSelected])

  // Búsqueda de datos de facturación (solo cuando searchCi cambia - búsqueda manual)
  const { data: billingData, isFetching: isSearchingBilling } = useSearchBilling(searchCi)

  // Handler para seleccionar un resultado de billing
  const handleSelectBilling = (data: typeof billingData) => {
    if (data) {
      onBillingChange({
        ...billing,
        ci: data.ci,
        name: data.name || '',
        phone: data.phone || '',
        email: data.email || '',
        complemento: data.complemento || '',
        codigoTipoDocumentoIdentidad: data.codigoTipoDocumentoIdentidad || billing.codigoTipoDocumentoIdentidad
      })
      setShowBillingResults(false)
      setSearchCi('')
    }
  }

  const handleBillingFieldChange = (field: keyof BillingInfo, value: string) => {
    onBillingChange({
      ...billing,
      [field]: value
    })
  }

  const handleTipoDocumentoChange = (codigo: number) => {
    onBillingChange({
      ci: '',
      name: '',
      phone: '',
      email: '',
      complemento: '',
      codigoTipoDocumentoIdentidad: codigo
    })
    setNitValidationStatus('idle')
    setNitValidationMessage('')
    setShowBillingResults(false)
    setSearchCi('')
  }

  // Sin datos de facturación el back rechaza la venta: se exigen antes de
  // elegir el método de pago, que es cuando el cajero todavía tiene al cliente
  // enfrente para pedírselos.
  const REQUIRE_BILLING = true

  // Cobrando la diferencia de una corrección ya guardada. A diferencia de una
  // venta nueva, acá la venta YA existe antes de elegir el medio de pago: la
  // creó el guardado de la corrección
  const cobrandoDiferencia = montoACobrar !== null

  // Validación completa del billing.
  //
  // Cobrando una diferencia no se piden: la venta ya tiene los suyos y no se
  // vuelven a mandar. Sin esta salida, el formulario vacío dejaba los medios
  // de pago deshabilitados y no había forma de cobrar
  const isBillingValid =
    cobrandoDiferencia ||
    !REQUIRE_BILLING ||
    (billing.ci.trim().length > 0 && isCiFormatValid && (isNitSelected ? nitValidationStatus === 'valid' : true))

  // Repartir el cobro entre varios medios: se pide a propósito, para que el
  // caso de siempre (un solo medio) siga siendo un clic
  const [combinado, setCombinado] = useState(false)

  // Lo que ya quedó registrado en la venta, por medio. Solo tiene más de una
  // línea cuando se cobró combinado
  const repartoDelCobro = useMemo(() => {
    if (!orderData) return []

    return [
      { nombre: 'Efectivo', monto: Number(orderData.cashPaid ?? 0) },
      { nombre: 'Tarjeta', monto: Number(orderData.cardPaid ?? 0) },
      { nombre: 'QR', monto: Number(orderData.qrPaid ?? 0) },
      { nombre: 'Gift card', monto: Number(orderData.giftCardApplied ?? 0) }
    ].filter(parte => parte.monto > 0)
  }, [orderData])

  // El cobro ya quedo registrado en la venta (un medio o combinado). Desde ahi
  // la pantalla muestra lo REGISTRADO, no `selectedPayment`: tras un cobro
  // combinado sin QR el POS pone 'cash' solo para habilitar "Confirmar", y
  // con eso una venta pagada entera con gift card mostraba "Efectivo" y pedia
  // el monto recibido
  const cobroRegistrado = repartoDelCobro.length > 0
  const efectivoACobrar = Number(orderData?.cashPaid ?? 0)
  const tarjetaACobrar = Number(orderData?.cardPaid ?? 0)

  const iconoDeParte: Record<string, string> = { Efectivo: '💵', Tarjeta: '💳', QR: '📱', 'Gift card': '🎁' }

  // Recuadro de efectivo: sin cobro registrado, el de siempre; con cobro, solo
  // si una parte va en efectivo
  const mostrarEfectivo = selectedPayment === 'cash' && (!cobroRegistrado || efectivoACobrar > 0)

  const mostrarTarjeta =
    selectedPayment !== 'qr' && (cobroRegistrado ? tarjetaACobrar > 0 : selectedPayment === 'card')

  // Cobro combinado con una parte por QR: el QR es solo por esa parte
  const qrPaid = Number(orderData?.qrPaid ?? 0)
  const esCobroCombinado = repartoDelCobro.length > 1 && qrPaid > 0

  // Anticipo ya pagado al encargar el pedido (0 en una venta normal)
  const advanceApplied = parseFloat(repriceData?.advanceApplied || '0') || 0

  // Si el anticipo cubrio todo no queda nada por cobrar, y el back rechaza esa
  // venta con QR: quedaba PENDING sin forma de confirmarla. Solo efectivo.
  const sinSaldo = !!repriceData?.amountDue && parseFloat(repriceData.amountDue) === 0
  const metodosDisponibles = sinSaldo ? paymentMethods.filter(method => method.id === 'cash') : paymentMethods

  const totalToPay = useMemo(() => {
    // La diferencia de una edición: lo ya pagado no se vuelve a cobrar
    if (montoACobrar !== null) return montoACobrar

    // amountDue = total - anticipo. Cobrar el total le cobraria dos veces el anticipo.
    if (repriceData?.amountDue) {
      return parseFloat(repriceData.amountDue)
    }

    if (orderData) {
      return typeof orderData.totalPrice === 'string' ? parseFloat(orderData.totalPrice) : orderData.totalPrice
    }

    if (repriceData) {
      return parseFloat(repriceData.total)
    }

    return 0
  }, [orderData, repriceData, montoACobrar])

  const cashChange = useMemo(() => {
    const received = parseFloat(cashReceived)

    if (isNaN(received) || received <= 0) return null

    // Con el cobro repartido, el cambio es contra la parte en efectivo, no
    // contra el total: 100 efectivo + 80 tarjeta y entregan 100 → cambio 0
    return received - (cobroRegistrado ? efectivoACobrar : totalToPay)
  }, [cashReceived, totalToPay, cobroRegistrado, efectivoACobrar])

  const montoDelQr = esCobroCombinado ? qrPaid : totalToPay

  useEffect(() => {
    if (!open || selectedPayment !== 'cash') {
      setCashReceived('')
    }
  }, [open, selectedPayment])

  const formatCurrency = (amount: number | string) => {
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount

    // Bolivianos: la plantilla venia con pesos colombianos y mostraba "$ 858"
    return `Bs ${(numAmount || 0).toFixed(2)}`
  }

  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60)
    const secs = seconds % 60

    return `${minutes}:${secs.toString().padStart(2, '0')}`
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth='sm'
      fullWidth
      disableEscapeKeyDown={currentStep === 'ORDER_CREATED'}
    >
      <DialogTitle>
        <Typography variant='h5' fontWeight='bold'>
          {isEditingOrder
            ? `Confirmar Edición - Venta #${orderData?.inherited_id ?? editingOrderId}`
            : orderData
              ? `Método de Pago - Venta #${orderData.inherited_id ?? orderData.id}`
              : 'Seleccione Método de Pago'}
          {timeRemaining > 0 && orderData && !isEditingOrder && (
            <Paper sx={{ p: 2, mb: 3, bgcolor: 'warning.lighter', border: 1, borderColor: 'warning.main' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
                <Typography variant='body1' fontWeight='bold' color='warning.dark'>
                  ⏱️ Tiempo restante: {formatTime(timeRemaining)}
                </Typography>
                <Typography variant='caption' color='text.secondary'>
                  {timeRemaining < 60 ? '¡Cancela antes del tiempo limite!' : 'Stock reservado'}
                </Typography>
              </Box>
              <LinearProgress
                variant='determinate'
                value={timerProgress}
                sx={{
                  height: 8,
                  borderRadius: 4,
                  '& .MuiLinearProgress-bar': {
                    bgcolor: timeRemaining < 60 ? 'error.main' : 'warning.main'
                  }
                }}
              />
            </Paper>
          )}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Paper
          sx={{ p: 3, mb: 3, textAlign: 'center', bgcolor: isEditingOrder ? 'warning.lighter' : 'primary.lighter' }}
        >
          <Typography variant='h4' color={isEditingOrder ? 'warning' : 'primary'} fontWeight='bold'>
            {montoACobrar !== null
              ? `Diferencia a cobrar: Bs ${totalToPay.toFixed(2)}`
              : `${isEditingOrder ? 'Nuevo Total: ' : 'Total a pagar: '}${
                  orderData && !advanceApplied
                    ? formatCurrency(orderData.totalPrice)
                    : repriceData || orderData
                      ? `Bs ${totalToPay.toFixed(2)}`
                      : 'Bs 0.00'
                }`}
          </Typography>

          {/* De dónde sale ese número: el cliente no paga de nuevo lo que ya
              pagó, y esta venta reemplaza a la anterior */}
          {montoACobrar !== null && orderData && (
            <Typography variant='caption' color='text.secondary'>
              La venta corregida es de {formatCurrency(orderData.totalPrice)}; el resto ya estaba pagado.
            </Typography>
          )}

          {/* Editar es corregir un registro, no volver a vender: lo ya cobrado
              mantiene su precio aunque hoy sea otro. Sin decirlo, el cajero ve
              un total que no coincide con el catalogo y cree que es un error */}
          {isEditingOrder && keptPrices.length > 0 && (
            <Box sx={{ mt: 2, textAlign: 'left' }}>
              <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 0.5 }}>
                SE CONSERVA EL PRECIO DE LA VENTA ORIGINAL
              </Typography>
              {keptPrices.map(kept => (
                <Typography key={kept.productId} variant='caption' sx={{ display: 'block' }}>
                  {kept.productName}: Bs{' '}
                  {(kept.unitPrice * (1 - (kept.discountValue || 0) / 100)).toFixed(2)}
                  {kept.remaining > 0
                    ? ` · quedan ${kept.remaining} u. a ese precio`
                    : ' · sin unidades a ese precio'}
                </Typography>
              ))}
              <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 0.5 }}>
                Lo que supere esas unidades va al precio de hoy.
              </Typography>
            </Box>
          )}

          {/* Con un pedido cobrado por adelantado, el total facturado y lo que
              se cobra en caja son distintos: hay que mostrar las dos cifras */}
          {advanceApplied > 0 && repriceData && (
            <Box sx={{ mt: 2 }}>
              <Typography variant='body2' color='text.secondary'>
                Total de la venta: Bs {parseFloat(repriceData.total).toFixed(2)}
              </Typography>
              <Typography variant='body2' color='success.main' fontWeight='bold'>
                Ya pagó al encargar: Bs {advanceApplied.toFixed(2)}
              </Typography>
            </Box>
          )}
        </Paper>

        {!orderData && !isEditingOrder && (
          <Paper sx={{ p: 2, mb: 3, bgcolor: 'action.hover' }}>
            <Typography variant='subtitle2' fontWeight='bold' sx={{ mb: 2 }}>
              Datos de Facturación
            </Typography>

            {/* Select Tipo de Documento */}
            <FormControl fullWidth size='small' sx={{ mb: 1.5 }}>
              <InputLabel>Tipo de Documento *</InputLabel>
              <Select
                value={billing.codigoTipoDocumentoIdentidad}
                label='Tipo de Documento *'
                onChange={e => handleTipoDocumentoChange(e.target.value as number)}
              >
                {TIPOS_DOCUMENTO_IDENTIDAD.map(tipo => (
                  <MenuItem key={tipo.codigoClasificador} value={tipo.codigoClasificador}>
                    {tipo.descripcion}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Box sx={{ position: 'relative', mb: 1.5 }}>
              <TextField
                fullWidth
                size='small'
                label={isNitSelected ? 'NIT *' : 'Número de Documento *'}
                value={billing.ci}
                onChange={e => handleCiChange(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSearchBilling()
                  }
                }}
                required
                error={(billing.ci.length > 0 && !isCiFormatValid) || nitValidationStatus === 'invalid'}
                helperText={
                  !isCiFormatValid
                    ? 'Solo se permiten números'
                    : nitValidationStatus === 'invalid'
                      ? `✗ ${nitValidationMessage}`
                      : nitValidationStatus === 'valid'
                        ? `✓ ${nitValidationMessage}`
                        : billing.ci.length >= 5
                          ? `Presione Enter o click en buscar`
                          : undefined
                }
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position='end'>
                        {isSearchingBilling || verificarNitMutation.isPending ? (
                          <CircularProgress size={18} />
                        ) : (
                          <IconButton
                            size='small'
                            onClick={handleSearchBilling}
                            disabled={billing.ci.length < 5 || !isCiFormatValid}
                            sx={{ p: 0.5 }}
                          >
                            <i className='tabler-search' style={{ fontSize: '18px' }} />
                          </IconButton>
                        )}
                      </InputAdornment>
                    )
                  },
                  formHelperText: {
                    sx: {
                      color:
                        nitValidationStatus === 'valid'
                          ? 'success.main'
                          : nitValidationStatus === 'invalid'
                            ? 'error.main'
                            : undefined
                    }
                  }
                }}
                placeholder={requiresOnlyNumbers ? 'Solo números' : 'Número de documento'}
              />
              {/* Lista de resultados de búsqueda */}
              {showBillingResults && billingData && !isSearchingBilling && (
                <Paper
                  elevation={3}
                  sx={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 10,
                    mt: 0.5,
                    maxHeight: 200,
                    overflow: 'auto'
                  }}
                >
                  <Box
                    sx={{
                      p: 1.5,
                      cursor: 'pointer',
                      '&:hover': { bgcolor: 'action.hover' },
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <Box onClick={() => handleSelectBilling(billingData)} sx={{ flex: 1 }}>
                      <Typography variant='body2' fontWeight='bold'>
                        {billingData.name || 'Sin nombre'}
                      </Typography>
                      <Typography variant='caption' color='text.secondary'>
                        {tipoDocumentoNombre}: {billingData.ci}
                        {billingData.complemento && ` - ${billingData.complemento}`}
                        {billingData.phone && ` • Tel: ${billingData.phone}`}
                      </Typography>
                    </Box>
                    <IconButton
                      size='small'
                      onClick={e => {
                        e.stopPropagation()
                        setShowBillingResults(false)
                        setSearchCi('')
                      }}
                      sx={{ p: 0.25 }}
                    >
                      <i className='tabler-x' style={{ fontSize: '14px' }} />
                    </IconButton>
                  </Box>
                </Paper>
              )}
              {/* Mensaje cuando no hay resultados */}
              {showBillingResults && !billingData && !isSearchingBilling && searchCi.length >= 5 && (
                <Paper
                  elevation={3}
                  sx={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 10,
                    mt: 0.5,
                    p: 1.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <Typography variant='body2' color='text.secondary'>
                    No se encontró registro para este {tipoDocumentoNombre}
                  </Typography>
                  <IconButton
                    size='small'
                    onClick={() => {
                      setShowBillingResults(false)
                      setSearchCi('')
                    }}
                    sx={{ p: 0.25 }}
                  >
                    <i className='tabler-x' style={{ fontSize: '14px' }} />
                  </IconButton>
                </Paper>
              )}
            </Box>
            <TextField
              fullWidth
              size='small'
              label='Nombre'
              value={billing.name || ''}
              onChange={e => handleBillingFieldChange('name', e.target.value)}
              sx={{ mb: 1.5 }}
            />
            <Box sx={{ display: 'flex', gap: 1, mb: 1.5 }}>
              <TextField
                size='small'
                label='Teléfono'
                value={billing.phone || ''}
                onChange={e => handleBillingFieldChange('phone', e.target.value)}
                sx={{ flex: 1 }}
              />
              <TextField
                size='small'
                label='Complemento'
                value={billing.complemento || ''}
                onChange={e => handleBillingFieldChange('complemento', e.target.value)}
                sx={{ width: 120 }}
                placeholder='Ej: LP'
              />
            </Box>
            <TextField
              fullWidth
              size='small'
              label='Email'
              type='email'
              value={billing.email || ''}
              onChange={e => handleBillingFieldChange('email', e.target.value)}
            />
          </Paper>
        )}

        {/* Los medios se eligen mientras no haya venta creada (el flujo normal)
            o cuando hay una diferencia por cobrar y todavía no se eligió con
            qué: ahí la venta existe desde antes */}
        {((!orderData && !isEditingOrder) || (cobrandoDiferencia && !selectedPayment)) && (
          <>
            <Typography variant='subtitle2' fontWeight='bold' sx={{ mb: 2 }}>
              {cobrandoDiferencia ? 'Cómo cobra la diferencia' : 'Seleccione Método de Pago'}
            </Typography>

            {sinSaldo && (
              <Alert severity='info' sx={{ mb: 3 }}>
                El anticipo cubre toda la venta: no hay nada que cobrar. Confirme en efectivo.
              </Alert>
            )}
            {/* El reparto entre medios es una opción más: elegir uno solo
                sigue siendo un clic, como siempre */}
            {combinado ? (
              <Box>
                <Button size='small' sx={{ mb: 2 }} onClick={() => setCombinado(false)} disabled={isLoading}>
                  ← Volver a un solo medio
                </Button>

                <MixedPaymentPanel
                  porCobrar={totalToPay}
                  isLoading={isLoading}
                  codigoEscaneado={codigoGiftCardEscaneado}
                  onCobrar={(partes, giftCard) => onCobroCombinado?.(partes, giftCard)}
                />
              </Box>
            ) : (
              <>
            <Grid container spacing={2}>
              {metodosDisponibles.map(method => (
                <Grid size={{ xs: 6 }} key={method.id}>
                  <Card
                    sx={{
                      cursor: isBillingValid && !isLoading ? 'pointer' : 'not-allowed',
                      border: 2,
                      borderColor: selectedPayment === method.id ? method.color : 'divider',
                      textAlign: 'center',
                      transition: 'all 0.2s',
                      opacity: isBillingValid ? 1 : 0.5,
                      '&:hover': {
                        borderColor: isBillingValid ? method.color : 'divider',
                        boxShadow: isBillingValid ? 2 : 0
                      }
                    }}
                    onClick={() => isBillingValid && !isLoading && onPaymentSelect(method.id as 'cash' | 'card' | 'qr')}
                  >
                    <CardContent>
                      <Box sx={{ fontSize: '3rem', mb: 1 }}>{method.icon}</Box>
                      <Typography variant='h6' fontWeight='medium'>
                        {method.name}
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>

            {onCobroCombinado && !sinSaldo && (
              <Button
                fullWidth
                variant='outlined'
                sx={{ mt: 2 }}
                disabled={!isBillingValid || isLoading}
                startIcon={<i className='tabler-arrows-split' />}
                onClick={() => setCombinado(true)}
              >
                Pagar con varios medios o gift card
              </Button>
            )}
              </>
            )}

            {!isBillingValid && !cobrandoDiferencia && (
              <Typography variant='caption' color='error' sx={{ mt: 2, display: 'block', textAlign: 'center' }}>
                {!billing.ci.trim()
                  ? 'Ingrese el número de documento para seleccionar método de pago'
                  : !isCiFormatValid
                    ? 'El formato del documento no es válido'
                    : isNitSelected && nitValidationStatus !== 'valid'
                      ? 'El NIT debe ser verificado y válido'
                      : 'Complete los datos de facturación'}
              </Typography>
            )}
          </>
        )}

        {orderData && selectedPayment && (
          <Paper sx={{ p: 3, mb: 2, bgcolor: 'action.hover' }}>
            <Typography variant='caption' color='text.secondary' display='block' gutterBottom>
              {repartoDelCobro.length > 1 ? 'Se cobra así:' : 'Método de pago seleccionado:'}
            </Typography>

            {/* Con varios medios no alcanza un ícono: el cajero necesita ver
                cuánto va en cada uno para cobrarlo bien */}
            {repartoDelCobro.length > 1 ? (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                {repartoDelCobro.map(parte => (
                  <Box key={parte.nombre} className='flex items-center justify-between'>
                    <Typography variant='body2'>{parte.nombre}</Typography>
                    <Typography variant='body2' fontWeight='bold'>
                      Bs {parte.monto.toFixed(2)}
                    </Typography>
                  </Box>
                ))}
              </Box>
            ) : cobroRegistrado ? (

              // Un solo medio registrado: ese, con su monto (p. ej. todo con gift card)
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Box sx={{ fontSize: '2rem' }}>{iconoDeParte[repartoDelCobro[0].nombre]}</Box>
                <Typography variant='h6' fontWeight='bold'>
                  {repartoDelCobro[0].nombre}
                </Typography>
                <Typography variant='h6' fontWeight='bold' sx={{ ml: 'auto' }}>
                  Bs {repartoDelCobro[0].monto.toFixed(2)}
                </Typography>
              </Box>
            ) : (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Box sx={{ fontSize: '2rem' }}>{paymentMethods.find(m => m.id === selectedPayment)?.icon}</Box>
                <Typography variant='h6' fontWeight='bold'>
                  {paymentMethods.find(m => m.id === selectedPayment)?.name}
                </Typography>
              </Box>
            )}
          </Paper>
        )}

        {/* Sección de pago con QR */}
        {selectedPayment === 'qr' && (
          <Paper sx={{ p: 4, mt: 3, textAlign: 'center', bgcolor: 'action.hover' }}>
            {qrData && qrData.qr ? (
              <>
                {/* Mostrar QR generado desde el backend (base64) */}
                <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
                  <img
                    src={qrData.qr.startsWith('data:') ? qrData.qr : `data:image/png;base64,${qrData.qr}`}
                    alt='Código QR para pago'
                    style={{
                      width: '300px',
                      height: '300px',
                      objectFit: 'contain',
                      border: '2px solid #ddd',
                      borderRadius: '8px',
                      backgroundColor: 'white'
                    }}
                  />
                </Box>
                <Typography variant='h6' sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                  Escanea para pagar
                </Typography>
                {/* Lo que cobra ESTE QR. En un cobro combinado el back genera el
                    QR solo por la parte QR (qrPaid), no por el total: mostrar el
                    total confundia al cliente y al cajero. En un pago solo por QR
                    va lo que se COBRA (con anticipo, el total incluye plata ya pagada) */}
                <Typography variant='h5' color='primary' fontWeight='bold'>
                  {formatCurrency(montoDelQr)}
                </Typography>

                {esCobroCombinado && (
                  <Box sx={{ mt: 2, mx: 'auto', maxWidth: 280, textAlign: 'left' }}>
                    {repartoDelCobro.map(parte => (
                      <Box key={parte.nombre} className='flex justify-between'>
                        <Typography variant='body2' fontWeight={parte.nombre === 'QR' ? 'bold' : undefined}>
                          {parte.nombre === 'QR' ? 'QR (este código)' : `${parte.nombre} (en mostrador)`}
                        </Typography>
                        <Typography variant='body2' fontWeight={parte.nombre === 'QR' ? 'bold' : undefined}>
                          {formatCurrency(parte.monto)}
                        </Typography>
                      </Box>
                    ))}
                    <Divider sx={{ my: 1 }} />
                    <Box className='flex justify-between'>
                      <Typography variant='body2' color='text.secondary'>
                        Total a cobrar
                      </Typography>
                      <Typography variant='body2' color='text.secondary'>
                        {formatCurrency(repartoDelCobro.reduce((sum, parte) => sum + parte.monto, 0))}
                      </Typography>
                    </Box>
                  </Box>
                )}

                <Box sx={{ mt: 2 }}>
                  <CircularProgress size={24} />
                  <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
                    Esperando confirmación de pago...
                  </Typography>
                </Box>
              </>
            ) : (
              <>
                {/* Mostrar mientras se genera el QR */}
                <CircularProgress size={60} />
                <Typography variant='h6' sx={{ mt: 2, fontWeight: 'bold' }}>
                  Generando código QR...
                </Typography>
              </>
            )}
          </Paper>
        )}

        {mostrarEfectivo && (
          <Paper sx={{ p: 4, mt: 3, bgcolor: 'success.lighter' }}>
            <Box sx={{ textAlign: 'center', mb: 3 }}>
              <Typography sx={{ fontSize: '3rem', mb: 1 }}>💵</Typography>
              <Typography variant='h6' fontWeight='bold'>
                Pago en Efectivo
              </Typography>
              {cobroRegistrado && repartoDelCobro.length > 1 && (
                <Typography variant='body2' color='text.secondary'>
                  A cobrar en efectivo: Bs {efectivoACobrar.toFixed(2)}
                </Typography>
              )}
            </Box>

            <TextField
              fullWidth
              label='Monto recibido (Bs)'
              type='number'
              value={cashReceived}
              onChange={e => setCashReceived(e.target.value)}
              placeholder='0.00'
              slotProps={{
                htmlInput: { min: 0, step: 0.01 }
              }}
              sx={{
                mb: 2,
                '& .MuiOutlinedInput-root': {
                  backgroundColor: 'white'
                }
              }}
            />

            {cashChange !== null && (
              <Alert
                severity={cashChange >= 0 ? 'success' : 'error'}
                sx={{ mt: 2 }}
                icon={cashChange >= 0 ? <span>💰</span> : <span>⚠️</span>}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <Typography variant='body1' fontWeight='bold'>
                    {cashChange >= 0 ? 'Cambio a devolver:' : 'Falta:'}
                  </Typography>
                  <Typography variant='h5' fontWeight='bold'>
                    Bs {Math.abs(cashChange).toFixed(2)}
                  </Typography>
                </Box>
              </Alert>
            )}
          </Paper>
        )}

        {mostrarTarjeta && (
          <Paper sx={{ p: 4, mt: 3, textAlign: 'center', bgcolor: 'info.lighter' }}>
            <Typography sx={{ fontSize: '4rem', mb: 2 }}>💳</Typography>
            <Typography variant='h6' fontWeight='bold'>
              Pago con Tarjeta
            </Typography>
            {cobroRegistrado && repartoDelCobro.length > 1 && (
              <Typography variant='body2' color='text.secondary'>
                A cobrar con tarjeta: Bs {tarjetaACobrar.toFixed(2)}
              </Typography>
            )}
          </Paper>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 3, gap: 2 }}>
        {isEditingOrder ? (
          <>
            {/* Modo edición*/}
            <Button onClick={onClose} variant='outlined' fullWidth disabled={isLoading}>
              Cancelar
            </Button>
            <Button
              variant='contained'
              color='warning'
              onClick={onConfirmPayment}
              disabled={isLoading}
              startIcon={isLoading ? <CircularProgress size={20} color='inherit' /> : <span>✓</span>}
              fullWidth
            >
              {isLoading ? 'Actualizando...' : 'Confirmar Cambios'}
            </Button>
          </>
        ) : !orderData ? (
          <Button onClick={onClose} variant='outlined' fullWidth>
            Cerrar
          </Button>
        ) : (
          <>
            {/* Cobrando una diferencia, "cancelar" no cancela la venta: deshace
                la corrección y la venta vuelve a quedar como estaba */}
            {cobrandoDiferencia && onCancelEdit ? (
              <Button onClick={onCancelEdit} color='error' variant='outlined' disabled={isLoading} fullWidth>
                Deshacer la corrección
              </Button>
            ) : (
              <Button
                onClick={onCancelOrder}
                color='error'
                variant='outlined'
                disabled={isLoading || (currentStep === 'PAYMENT' && selectedPayment !== 'qr')}
                fullWidth
              >
                Cancelar Orden
              </Button>
            )}

            {/* Confirmar: solo con un medio ya elegido que no sea QR (el QR lo
                confirma el banco). El cronómetro solo frena cuando existe: en
                una diferencia puede no haber ninguno que mirar */}
            {!!selectedPayment && selectedPayment !== 'qr' && (
              <Button
                variant='contained'
                onClick={onConfirmPayment}
                disabled={isLoading || (!cobrandoDiferencia && timeRemaining === 0)}
                startIcon={isLoading ? <CircularProgress size={20} color='inherit' /> : <span>💳</span>}
                fullWidth
              >
                {isLoading ? 'Procesando...' : 'Confirmar Pago'}
              </Button>
            )}
          </>
        )}
      </DialogActions>
    </Dialog>
  )
}

export default PaymentDialog
