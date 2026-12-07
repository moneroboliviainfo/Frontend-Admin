'use client'

// Configuración de las gift cards (doc 18 §1). Solo ADMIN y SUPERVISOR.
//
// El interruptor apaga la VENTA, no el uso: una gift card ya pagada se puede
// gastar siempre, porque el cliente pagó por ella. Por eso el texto no dice
// "desactivar gift cards" a secas.
//
// Y hay una trampa que conviene avisar antes y no con un 409 al vender: sin
// los dos códigos SIAT no se puede vender aunque el interruptor esté
// encendido, porque cada gift card se factura sola al cobrarse.

import { useEffect, useState } from 'react'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import CardContent from '@mui/material/CardContent'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import Skeleton from '@mui/material/Skeleton'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import { useAppSettings, useUpdateAppSettings } from '@/hooks/useAppSettings'

type Props = {
  showMessage: (message: string, severity: 'success' | 'error') => void
}

const GiftCardSettings = ({ showMessage }: Props) => {
  const { data, isLoading } = useAppSettings()
  const updateSettings = useUpdateAppSettings()

  const [enabled, setEnabled] = useState(false)
  const [noVence, setNoVence] = useState(false)
  const [meses, setMeses] = useState('')
  const [minimo, setMinimo] = useState('')
  const [codigoSin, setCodigoSin] = useState('')
  const [unidad, setUnidad] = useState('')

  useEffect(() => {
    if (!data) return

    setEnabled(!!data.giftCardsEnabled)
    setNoVence(data.giftCardValidityMonths === null)
    setMeses(data.giftCardValidityMonths === null ? '' : String(data.giftCardValidityMonths))
    setMinimo(String(Number(data.giftCardMinAmount ?? 0)))
    setCodigoSin(data.giftCardCodigoProductoSin === null ? '' : String(data.giftCardCodigoProductoSin))
    setUnidad(data.giftCardUnidadMedida === null ? '' : String(data.giftCardUnidadMedida))
  }, [data])

  const mesesNum = parseInt(meses, 10)
  const minimoNum = parseFloat(minimo)

  const mesesError = !noVence && (!meses.trim() || isNaN(mesesNum) || mesesNum < 1 || mesesNum > 120)
  const minimoError = !minimo.trim() || isNaN(minimoNum) || minimoNum <= 0

  // Sin los dos códigos la venta falla aunque esté encendida: se avisa acá
  const faltanCodigos = !codigoSin.trim() || !unidad.trim()

  const guardar = async () => {
    try {
      await updateSettings.mutateAsync({
        giftCardsEnabled: enabled,
        giftCardValidityMonths: noVence ? null : mesesNum,
        giftCardMinAmount: minimoNum,
        giftCardCodigoProductoSin: codigoSin.trim() ? parseInt(codigoSin, 10) : null,
        giftCardUnidadMedida: unidad.trim() ? parseInt(unidad, 10) : null
      })
      showMessage('Configuración de gift cards actualizada', 'success')
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo guardar la configuración', 'error')
    }
  }

  return (
    <Card>
      <CardHeader
        title='Gift cards'
        subheader='Tarjetas de regalo prepagadas: se venden en la tienda y en la web, y se usan como parte del pago de una venta.'
      />

      <Divider />

      <CardContent>
        {isLoading ? (
          <Box>
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} height={56} sx={{ mb: 2 }} />
            ))}
          </Box>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5, maxWidth: 520 }}>
            <Box>
              <FormControlLabel
                control={<Switch checked={enabled} onChange={e => setEnabled(e.target.checked)} />}
                label='Se pueden vender gift cards'
              />
              <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                Apagado, nadie puede vender una gift card nueva, ni en la tienda ni en la web. Las que ya están
                pagadas <strong>se siguen usando igual</strong>: el cliente pagó por ellas.
              </Typography>
            </Box>

            {enabled && faltanCodigos && (
              <Alert severity='warning'>
                Faltan los dos códigos de facturación de más abajo. Sin ellos no se va a poder vender ninguna, porque
                cada gift card se factura sola al cobrarse.
              </Alert>
            )}

            <Box>
              <CustomTextField
                fullWidth
                label='Monto mínimo (Bs)'
                value={minimo}
                error={minimoError}
                onChange={e => setMinimo(e.target.value.replace(/[^0-9.]/g, ''))}
              />
              <Typography variant='caption' color='text.secondary'>
                Lo menos que se puede cargar en una gift card. No hay máximo.
              </Typography>
            </Box>

            <Box>
              <FormControlLabel
                control={<Switch checked={noVence} onChange={e => setNoVence(e.target.checked)} />}
                label='No vencen'
              />

              {!noVence && (
                <CustomTextField
                  fullWidth
                  type='number'
                  label='Vigencia (meses)'
                  value={meses}
                  error={mesesError}
                  onChange={e => setMeses(e.target.value)}
                  inputProps={{ min: 1, max: 120 }}
                  sx={{ mt: 2 }}
                />
              )}

              <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 1 }}>
                Se cuenta desde que la gift card <strong>se cobra</strong>, no desde que se emite, y vale hasta el
                final de ese día. Cambiarlo solo afecta a las que se cobren desde ahora. Entre 1 y 120 meses.
              </Typography>
            </Box>

            <Divider />

            <Box>
              <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 2 }}>
                FACTURACIÓN DE LA EMISIÓN — LOS DEFINE EL CONTADOR
              </Typography>

              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                <CustomTextField
                  type='number'
                  label='Código de producto SIN'
                  value={codigoSin}
                  onChange={e => setCodigoSin(e.target.value)}
                  className='max-sm:is-full sm:is-[240px]'
                />
                <CustomTextField
                  type='number'
                  label='Unidad de medida SIAT'
                  value={unidad}
                  onChange={e => setUnidad(e.target.value)}
                  className='max-sm:is-full sm:is-[240px]'
                />
              </Box>

              <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 1 }}>
                Van en la factura que se emite al vender cada gift card. Si no está seguro de qué poner, pregúntele al
                contador: con un código equivocado la factura sale mal.
              </Typography>
            </Box>

            <Box className='flex justify-end'>
              <Button
                variant='contained'
                onClick={guardar}
                disabled={updateSettings.isPending || mesesError || minimoError}
                startIcon={
                  updateSettings.isPending ? <CircularProgress size={16} /> : <i className='tabler-device-floppy' />
                }
              >
                {updateSettings.isPending ? 'Guardando...' : 'Guardar cambios'}
              </Button>
            </Box>
          </Box>
        )}
      </CardContent>
    </Card>
  )
}

export default GiftCardSettings
