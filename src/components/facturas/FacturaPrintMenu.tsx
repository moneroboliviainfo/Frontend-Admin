'use client'

// Las opciones de impresión de una factura, en un solo botón.
//
// Reusa los mismos impresores que la venta de una prenda y la lista de
// facturas, así el papel sale idéntico en todos lados:
//   - `printInvoice`          -> la hoja, desde el navegador de la PC
//   - `printInvoiceBluetooth` -> el rollo de la térmica, desde el celular
//
// La factura llega como la manda el back (decimales como texto): la conversión
// la hace `facturaParaImprimir`, una sola vez, acá.
//
// Una factura ANULADA no se imprime: ya no es un documento válido y dárselo al
// cliente sería entregarle un comprobante que no existe para el SIN.

import { useState } from 'react'

import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'

import { printInvoice } from '@/utils/invoicePrinter'
import { printInvoiceBluetooth, isBluetoothAvailable } from '@/utils/bluetoothPrinter'
import { facturaParaImprimir } from '@/utils/normalizeFactura'

type Props = {

  // La factura cruda del back (de una venta, de una gift card, de cualquiera)
  factura: any

  size?: 'small' | 'medium'
  variant?: 'text' | 'outlined' | 'contained'
  label?: string
  onMessage?: (mensaje: string, severidad: 'success' | 'error') => void
}

const FacturaPrintMenu = ({ factura, size = 'small', variant = 'outlined', label = 'Imprimir', onMessage }: Props) => {
  const [menu, setMenu] = useState<null | HTMLElement>(null)
  const [enRollo, setEnRollo] = useState(false)

  if (!factura) return null

  const anulada = factura.estado === 'ANULADA'

  const cerrar = () => setMenu(null)

  const enLaHoja = () => {
    cerrar()
    printInvoice(facturaParaImprimir(factura))
  }

  const enElRollo = async () => {
    cerrar()
    setEnRollo(true)

    try {
      // Si la térmica no está conectada, el impresor pide el emparejamiento
      await printInvoiceBluetooth(facturaParaImprimir(factura))
      onMessage?.('Factura impresa', 'success')
    } catch (error: any) {
      onMessage?.(error?.message || 'No se pudo imprimir en la térmica', 'error')
    } finally {
      setEnRollo(false)
    }
  }

  const trabajando = enRollo

  // Anulada: el botón queda a la vista pero apagado, para que se entienda por
  // qué no se puede en vez de dejar un hueco
  if (anulada) {
    return (
      <Tooltip title='La factura está anulada: ya no es un documento válido'>
        <span>
          <Button size={size} variant={variant} disabled startIcon={<i className='tabler-printer-off' />}>
            {label}
          </Button>
        </span>
      </Tooltip>
    )
  }

  return (
    <>
      <Button
        size={size}
        variant={variant}
        disabled={trabajando}
        startIcon={trabajando ? <CircularProgress size={14} /> : <i className='tabler-printer' />}
        onClick={event => setMenu(event.currentTarget)}
      >
        {trabajando ? 'Imprimiendo...' : label}
      </Button>

      <Menu open={!!menu} anchorEl={menu} onClose={cerrar}>
        <MenuItem onClick={enLaHoja}>
          <ListItemIcon>
            <i className='tabler-file-text' />
          </ListItemIcon>
          <ListItemText primary='En hoja (desde la PC)' secondary='La factura completa' />
        </MenuItem>

        {/* El rollo necesita Web Bluetooth: en un navegador que no lo soporta
            la opción no se ofrece, en vez de fallar al apretarla */}
        {isBluetoothAvailable() && (
          <MenuItem onClick={enElRollo}>
            <ListItemIcon>
              <i className='tabler-bluetooth' />
            </ListItemIcon>
            <ListItemText primary='En rollo (desde el celular)' secondary='Térmica por Bluetooth' />
          </MenuItem>
        )}

      </Menu>
    </>
  )
}

export default FacturaPrintMenu
