'use client'

// Excel de gift cards (doc 18 §11): tres hojas — una fila por gift card con
// sus totales, el seguimiento de cada tipo, y cada uso en una venta.
//
// Se exporta lo que está filtrado en la pantalla, más el rango de fechas que
// se elija acá (sobre la fecha de venta).

import { useState } from 'react'

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'

import CustomTextField from '@core/components/mui/TextField'
import { giftCardService } from '@/services/giftCardService'
import type { GiftCardExportParams } from '@/types/api/giftCards'

type Props = {
  open: boolean
  onClose: () => void

  // Los filtros de la pantalla: se exporta lo mismo que se está viendo
  filtros: GiftCardExportParams
  showMessage: (mensaje: string, severidad: 'success' | 'error') => void
}

// Con `responseType: 'blob'` la respuesta de error TAMBIÉN viene como blob:
// leerla como `data.message` daría undefined y se perdería lo que dice el back
const mensajeDeError = async (error: any): Promise<string> => {
  const data = error?.response?.data

  if (data instanceof Blob) {
    try {
      return JSON.parse(await data.text())?.message || ''
    } catch {
      return ''
    }
  }

  return data?.message || ''
}

const ExportGiftCardsDialog = ({ open, onClose, filtros, showMessage }: Props) => {
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [exportando, setExportando] = useState(false)

  const exportar = async () => {
    setExportando(true)

    try {
      const blob = await giftCardService.exportToExcel({
        ...filtros,
        ...(desde ? { startDate: desde } : {}),
        ...(hasta ? { endDate: hasta } : {})
      })

      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = `gift-cards-${new Date().toISOString().split('T')[0]}.xlsx`
      link.click()
      window.URL.revokeObjectURL(url)

      onClose()
    } catch (error: any) {
      showMessage((await mensajeDeError(error)) || 'No se pudo generar el Excel', 'error')
    } finally {
      setExportando(false)
    }
  }

  return (
    <Dialog open={open} onClose={exportando ? undefined : onClose} maxWidth='xs' fullWidth>
      <DialogTitle>Exportar gift cards a Excel</DialogTitle>

      <DialogContent>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 4 }}>
          Tres hojas: una fila por gift card con lo cobrado y lo devuelto, el seguimiento de cada tipo, y cada uso en
          una venta.
        </Typography>

        <Box className='flex flex-wrap gap-4'>
          <CustomTextField
            type='date'
            label='Desde'
            value={desde}
            onChange={e => setDesde(e.target.value)}
            InputLabelProps={{ shrink: true }}
            className='max-sm:is-full sm:is-[160px]'
          />
          <CustomTextField
            type='date'
            label='Hasta'
            value={hasta}
            onChange={e => setHasta(e.target.value)}
            InputLabelProps={{ shrink: true }}
            className='max-sm:is-full sm:is-[160px]'
          />
        </Box>

        <Alert severity='info' sx={{ mt: 4 }}>
          Las fechas son las de <strong>venta</strong>. Sin fechas salen todas. Se respetan los filtros que tengas
          puestos en la pantalla.
        </Alert>
      </DialogContent>

      <DialogActions sx={{ p: 2, gap: 1 }}>
        <Button onClick={onClose} variant='outlined' disabled={exportando} fullWidth>
          Cancelar
        </Button>
        <Button
          onClick={exportar}
          variant='contained'
          fullWidth
          disabled={exportando}
          startIcon={exportando ? <CircularProgress size={16} color='inherit' /> : <i className='tabler-download' />}
        >
          {exportando ? 'Generando...' : 'Descargar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default ExportGiftCardsDialog
