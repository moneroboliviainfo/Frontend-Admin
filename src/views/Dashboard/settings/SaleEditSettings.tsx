'use client'

// Plazo para corregir o cancelar una venta ya cobrada (doc 19 §6.0).
//
// El plazo NO se congela en cada venta: bajarlo de 10 a 2 deja fuera de
// plazo, en el acto, a todas las ventas de hace más de dos días. Por eso el
// aviso de abajo.

import { useEffect, useState } from 'react'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import CardContent from '@mui/material/CardContent'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import Skeleton from '@mui/material/Skeleton'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import { useAppSettings, useUpdateAppSettings } from '@/hooks/useAppSettings'

type Props = {
  showMessage: (message: string, severity: 'success' | 'error') => void
}

// Si hoy se vendiera algo, hasta cuándo se podría corregir
const ultimoDia = (dias: number) => {
  const limite = new Date()

  limite.setDate(limite.getDate() + dias)

  return limite.toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' })
}

const SaleEditSettings = ({ showMessage }: Props) => {
  const [dias, setDias] = useState('')

  const { data, isLoading, isError } = useAppSettings()
  const actualizar = useUpdateAppSettings()

  useEffect(() => {
    if (data) setDias(String(data.saleEditDays))
  }, [data])

  const diasNum = parseInt(dias, 10)

  const diasError = !dias.trim() || isNaN(diasNum) || diasNum < 0 || diasNum > 365

  const hayCambios = !!data && diasNum !== data.saleEditDays

  const guardar = async () => {
    try {
      await actualizar.mutateAsync({ saleEditDays: diasNum })
      showMessage('Plazo actualizado', 'success')
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo guardar el plazo', 'error')
    }
  }

  if (isError) {
    return (
      <Card>
        <CardContent>
          <Alert severity='error'>No se pudo cargar la configuración.</Alert>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader
        title='Corregir o cancelar una venta'
        subheader='Hasta cuántos días después de cobrada se puede corregir o cancelar una venta.'
      />

      <Divider />

      <CardContent>
        {isLoading ? (
          <Box>
            {[...Array(2)].map((_, i) => (
              <Skeleton key={i} height={56} sx={{ mb: 2 }} />
            ))}
          </Box>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5, maxWidth: 520 }}>
            <Box>
              <CustomTextField
                fullWidth
                type='number'
                label='Días para corregir o cancelar'
                value={dias}
                onChange={e => setDias(e.target.value)}
                error={diasError}
                inputProps={{ min: 0, max: 365 }}
              />
              <Typography variant='caption' color='text.secondary'>
                El día de la venta cuenta como el día 0 y el plazo termina a las 23:59 del último día.{' '}
                <strong>0</strong> = solo el mismo día. Entre 0 y 365.
                {!diasError && (
                  <>
                    {' '}
                    Con {diasNum} {diasNum === 1 ? 'día' : 'días'}, una venta de hoy se podría corregir hasta el{' '}
                    <strong>{ultimoDia(diasNum)}</strong>.
                  </>
                )}
              </Typography>
            </Box>

            <Alert severity='warning'>
              El plazo vale para <strong>todas las ventas, también las ya hechas</strong>: no se guarda en cada
              venta. Si lo bajás, las ventas más viejas que el plazo nuevo dejan de poder corregirse o cancelarse en
              el acto. Una venta <strong>sin cobrar</strong> se cancela siempre, y una corrección ya empezada se
              puede terminar aunque el plazo venza en el medio.
            </Alert>

            <Box className='flex flex-wrap items-center justify-end gap-3'>
              <Button
                variant='contained'
                onClick={guardar}
                disabled={!hayCambios || diasError || actualizar.isPending}
                startIcon={
                  actualizar.isPending ? <CircularProgress size={16} /> : <i className='tabler-device-floppy' />
                }
              >
                {actualizar.isPending ? 'Guardando...' : 'Guardar cambios'}
              </Button>
            </Box>
          </Box>
        )}
      </CardContent>
    </Card>
  )
}

export default SaleEditSettings
