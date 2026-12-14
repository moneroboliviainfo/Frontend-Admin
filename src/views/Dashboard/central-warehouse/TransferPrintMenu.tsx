'use client'

// Todo lo que se imprime de un traslado, en un solo menú.
//
// Son tres papeles distintos y hasta ahora vivían sueltos en cada pantalla:
//
//   Remito               lo que la bodega despachó; va con el paquete
//   Comprobante          lo que la tienda contó al recibir; es el respaldo
//                        contra la central si faltó algo
//   Etiquetas            las de las prendas, para pegarlas al guardarlas
//   Lista de preparación la de un aviso de reposición por atender: con ella se
//                        recorre la bodega juntando lo que la tienda pidió
//
// Van en un menú y no como tres botones sueltos porque en la vista única la
// fila ya tiene sus acciones; con seis íconos más no se entendería nada.
//
// Cada papel aparece solo cuando tiene sentido (ver `remito`, `comprobante` y
// `filas` más abajo); si no hay ninguno, el botón no se dibuja.

import { useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Divider from '@mui/material/Divider'
import Tooltip from '@mui/material/Tooltip'
import ListItemIcon from '@mui/material/ListItemIcon'

import LabelBatchDialog from '@/components/labels/LabelBatchDialog'
import { isBluetoothAvailable } from '@/utils/bluetoothPrinter'
import {
  printDispatchNote,
  printDispatchNoteBluetooth,
  printReceptionReceipt,
  printReceptionReceiptBluetooth
} from '@/utils/receptionReceipt'
import { printDispatchNoteA4, printReceptionReceiptA4 } from '@/utils/a4Documents'
import type { BranchTransfer } from '@/types/api/branchTransfer'
import { useUserRole } from '@/hooks/useUserRole'
import { dispatchNoteOf, labelRowsOf, receptionReceiptOf } from './transfers'
import { isPendingNotice, printPickingFromPc, printPickingFromPhone } from './pickingList'

type Props = {
  transfer: BranchTransfer
}

const TransferPrintMenu = ({ transfer }: Props) => {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null)
  const [etiquetas, setEtiquetas] = useState(false)
  const queryClient = useQueryClient()
  const { isAdminLike } = useUserRole()

  const cerrar = () => setAnchor(null)

  const hacer = (accion: () => void) => () => {
    cerrar()
    accion()
  }

  // El remito y las etiquetas son de la mercadería que salió de la bodega:
  // una devolución va al revés y un pedido entre tiendas no lleva remito.
  // Anulado o perdido tampoco: no hay prendas ni paquete que acompañar
  const esReposicion = transfer.type === 'replenishment'
  const enJuego = transfer.status === 'in_transit' || transfer.status === 'received'

  const remito = esReposicion && enJuego
  const comprobante = esReposicion && transfer.status === 'received'
  const filas = remito ? labelRowsOf(transfer) : []
  const bluetooth = isBluetoothAvailable()

  // La lista es para la central: es la que busca en su bodega (y la unica que
  // puede pedir el stock con la tienda destino)
  const preparacion = isAdminLike && isPendingNotice(transfer)

  if (!remito && !comprobante && !preparacion && filas.length === 0) return null

  return (
    <>
      <Tooltip title='Imprimir'>
        <IconButton size='small' onClick={e => setAnchor(e.currentTarget)}>
          <i className='tabler-printer' />
        </IconButton>
      </Tooltip>

      <Menu anchorEl={anchor} open={!!anchor} onClose={cerrar}>
        {preparacion && (
          <MenuItem disabled sx={{ opacity: '1 !important', fontSize: '0.75rem' }}>
            LISTA DE PREPARACIÓN
          </MenuItem>
        )}
        {preparacion && (
          <MenuItem onClick={hacer(() => printPickingFromPc(queryClient, transfer.id))}>
            <ListItemIcon>
              <i className='tabler-receipt' />
            </ListItemIcon>
            En rollo (desde la PC)
          </MenuItem>
        )}
        {preparacion && bluetooth && (
          <MenuItem onClick={hacer(() => printPickingFromPhone(queryClient, transfer.id))}>
            <ListItemIcon>
              <i className='tabler-bluetooth' />
            </ListItemIcon>
            En rollo (desde el celular)
          </MenuItem>
        )}
        {preparacion && (remito || filas.length > 0) && <Divider />}

        {remito && (
          <MenuItem disabled sx={{ opacity: '1 !important', fontSize: '0.75rem' }}>
            REMITO {transfer.status === 'received' ? '(copia)' : ''}
          </MenuItem>
        )}
        {remito && (
          <MenuItem onClick={hacer(() => printDispatchNote(dispatchNoteOf(transfer)))}>
            <ListItemIcon>
              <i className='tabler-receipt' />
            </ListItemIcon>
            En rollo (desde la PC)
          </MenuItem>
        )}
        {remito && (
          <MenuItem onClick={hacer(() => printDispatchNoteA4(dispatchNoteOf(transfer)))}>
            <ListItemIcon>
              <i className='tabler-file-text' />
            </ListItemIcon>
            En hoja (desde la PC)
          </MenuItem>
        )}
        {remito && bluetooth && (
          <MenuItem onClick={hacer(() => printDispatchNoteBluetooth(dispatchNoteOf(transfer)))}>
            <ListItemIcon>
              <i className='tabler-bluetooth' />
            </ListItemIcon>
            En rollo (desde el celular)
          </MenuItem>
        )}

        {comprobante && <Divider />}
        {comprobante && (
          <MenuItem disabled sx={{ opacity: '1 !important', fontSize: '0.75rem' }}>
            COMPROBANTE DE RECEPCIÓN
          </MenuItem>
        )}
        {comprobante && (
          <MenuItem onClick={hacer(() => printReceptionReceipt(receptionReceiptOf(transfer)))}>
            <ListItemIcon>
              <i className='tabler-receipt' />
            </ListItemIcon>
            En rollo (desde la PC)
          </MenuItem>
        )}
        {comprobante && (
          <MenuItem onClick={hacer(() => printReceptionReceiptA4(receptionReceiptOf(transfer)))}>
            <ListItemIcon>
              <i className='tabler-file-text' />
            </ListItemIcon>
            En hoja (desde la PC)
          </MenuItem>
        )}
        {comprobante && bluetooth && (
          <MenuItem onClick={hacer(() => printReceptionReceiptBluetooth(receptionReceiptOf(transfer)))}>
            <ListItemIcon>
              <i className='tabler-bluetooth' />
            </ListItemIcon>
            En rollo (desde el celular)
          </MenuItem>
        )}

        {filas.length > 0 && <Divider />}
        {filas.length > 0 && (
          <MenuItem onClick={hacer(() => setEtiquetas(true))}>
            <ListItemIcon>
              <i className='tabler-tags' />
            </ListItemIcon>
            Etiquetas de las prendas…
          </MenuItem>
        )}
      </Menu>

      {/* El mismo diálogo de Productos → Variantes: PC y celular, los cinco
          tamaños. En camino sugiere lo despachado; recibido, lo que se contó */}
      {etiquetas && (
        <LabelBatchDialog
          open
          onClose={() => setEtiquetas(false)}
          title={`Etiquetas del #${transfer.id}`}
          rows={labelRowsOf(transfer)}
          groupBy='product'
        />
      )}
    </>
  )
}

export default TransferPrintMenu
