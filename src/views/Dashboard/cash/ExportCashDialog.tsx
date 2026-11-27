'use client'

// Excel de las cajas: `GET /dailyCash/export/exel` (solo ADMIN y SUPERVISOR).
//
// Va en un diálogo y no como un botón suelto porque el rango de fechas que
// pide el Excel NO filtra la tabla: el listado (`GET /dailyCash`) no acepta
// fechas. Si los campos estuvieran en la fila de filtros, parecería que la
// tabla debería cambiar y no cambia. Acá queda claro que son del archivo.
//
// El resto de los filtros son los que ya tiene la pantalla y se muestran para
// que nadie exporte creyendo que saca todo cuando está filtrando por una
// sucursal.

import { useEffect, useState } from 'react'

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import DateRangeFilter, { emptyRange, isInvertedRange } from '@/components/filters/DateRangeFilter'
import type { DateRange } from '@/components/filters/DateRangeFilter'
import { dailyCashService } from '@/services/dailyCashService'
import type { DailyCashStatus } from '@/types/api/dailyCash'

type Props = {
  open: boolean
  onClose: () => void

  // Los filtros aplicados en la pantalla: se exporta lo mismo que se ve
  status?: DailyCashStatus
  branchId?: number
  branchName?: string
  showMessage: (message: string, severity: 'success' | 'error') => void
}

// Con `responseType: 'blob'` la respuesta de error TAMBIEN viene como blob:
// leerla como `data.message` daria undefined y se perderia lo que dice el back
// (un 400 por el rango al reves, un 403 por el rol)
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

const etiquetaEstado: Record<DailyCashStatus, string> = {
  open: 'Solo las abiertas',
  closed: 'Solo las cerradas'
}

const ExportCashDialog = ({ open, onClose, status, branchId, branchName, showMessage }: Props) => {
  const [rango, setRango] = useState<DateRange>(emptyRange)
  const [exportando, setExportando] = useState(false)

  useEffect(() => {
    if (open) setRango(emptyRange)
  }, [open])

  // El back responde 400 con el rango al revés: se corta antes
  const invertido = isInvertedRange(rango)

  const exportar = async () => {
    setExportando(true)

    try {
      const blob = await dailyCashService.exportToExcel({
        ...(branchId ? { branchId } : {}),
        ...(status ? { status } : {}),
        ...(rango.from ? { startDate: rango.from } : {}),
        ...(rango.to ? { endDate: rango.to } : {})
      })

      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = `cajas-${new Date().toISOString().split('T')[0]}.xlsx`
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
      <DialogTitle>Exportar cajas a Excel</DialogTitle>

      <DialogContent>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 3 }}>
          Dos hojas: una fila por caja con sus totales y la diferencia, y el detalle de gastos y retiros.
        </Typography>

        <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 1 }}>
          FECHA DE APERTURA (opcional)
        </Typography>

        <DateRangeFilter value={rango} onChange={setRango} disabled={exportando} />

        <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 1 }}>
          Sin fechas salen todas. Los dos días se incluyen.
        </Typography>

        {/* Lo que se lleva del filtro de la pantalla: exportar "todo" cuando se
            está mirando una sucursal es el error fácil de cometer */}
        <Alert severity='info' sx={{ mt: 4 }}>
          <Box component='span' sx={{ display: 'block' }}>
            Sucursal: <strong>{branchId ? branchName || `#${branchId}` : 'todas'}</strong>
          </Box>
          <Box component='span' sx={{ display: 'block' }}>
            Estado: <strong>{status ? etiquetaEstado[status] : 'abiertas y cerradas'}</strong>
          </Box>
        </Alert>

        {/* Las abiertas salen con sus montos calculados en vivo */}
        {status !== 'closed' && (
          <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 2 }}>
            Las cajas abiertas salen como “Abierta (en vivo)”, con los montos de este momento.
          </Typography>
        )}
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} color='secondary' disabled={exportando}>
          Cancelar
        </Button>
        <Button
          variant='contained'
          onClick={exportar}
          disabled={exportando || invertido}
          startIcon={exportando ? <CircularProgress size={16} color='inherit' /> : <i className='tabler-download' />}
        >
          {exportando ? 'Generando...' : 'Descargar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default ExportCashDialog
