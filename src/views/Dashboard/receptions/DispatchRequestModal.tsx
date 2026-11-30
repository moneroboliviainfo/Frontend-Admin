'use client'

// Despachar un pedido que otra tienda le hizo a esta: sale de "Por enviar" y
// también de la vista única de Traslados, por eso vive en su propio archivo.
//
// Se saca tal cual estaba dentro de ToDispatchTable: misma lógica, mismos
// textos y las mismas reglas (si no sale todo, el motivo es obligatorio).

import { useEffect, useState } from 'react'

import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Alert from '@mui/material/Alert'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import tableStyles from '@core/styles/table.module.css'
import { useDispatchTransfer } from '@/hooks/useBranchTransfers'
import type { BranchTransfer } from '@/types/api/branchTransfer'
import { itemLabel } from '@/views/Dashboard/central-warehouse/transfers'
import { prendas } from '@/views/Dashboard/central-warehouse/units'

type Props = {
  transfer: BranchTransfer | null
  onClose: () => void
  showMessage: (message: string, severity: 'success' | 'error') => void
}

const DispatchRequestModal = ({ transfer, onClose, showMessage }: Props) => {
  const [partial, setPartial] = useState(false)
  const [quantities, setQuantities] = useState<Record<number, number>>({})
  const [note, setNote] = useState('')

  const dispatchTransfer = useDispatchTransfer()

  useEffect(() => {
    setPartial(false)
    setNote('')
    setQuantities(Object.fromEntries((transfer?.items || []).map(item => [item.id, item.quantity ?? 0])))
  }, [transfer])

  // Un pedido entre sucursales siempre trae cantidad (solo el aviso de
  // reposicion la deja en null)
  const requested = transfer?.items || []
  const totalRequested = requested.reduce((sum, item) => sum + (item.quantity ?? 0), 0)
  const totalToSend = requested.reduce((sum, item) => sum + (quantities[item.id] ?? 0), 0)

  const isShort = totalToSend < totalRequested
  const overRequested = requested.some(item => (quantities[item.id] ?? 0) > (item.quantity ?? 0))

  // El back arma el envio tomando primero de la bodega; lo que ahi no alcanza
  // sale de la tienda, donde la prenda esta a la venta. Conviene avisarlo.
  const deTienda = requested.reduce((sum, item) => sum + (item.fromSalesFloor || 0), 0)

  // Si no sale todo, la nota es obligatoria
  const isValid = !overRequested && (!isShort || !!note.trim())

  const handleDispatch = async () => {
    if (!transfer) return

    try {
      await dispatchTransfer.mutateAsync({
        transferId: transfer.id,
        data: partial
          ? {
              items: requested.map(item => ({ transferItemId: item.id, quantity: quantities[item.id] ?? 0 })),
              ...(note.trim() && { note: note.trim() })
            }
          : {}
      })

      showMessage(
        totalToSend === 0
          ? `Pedido #${transfer.id}: se informó que no se encontró la prenda`
          : `Pedido #${transfer.id} despachado`,
        'success'
      )
      onClose()
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo despachar', 'error')
    }
  }

  if (!transfer) return null

  return (
    <Dialog open onClose={onClose} maxWidth='sm' fullWidth>
      <DialogTitle>
        Despachar pedido #{transfer.id}
        <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
          {prendas(totalRequested)} para {transfer.destinationBranch?.name}
        </Typography>
      </DialogTitle>

      <DialogContent>
        <Alert severity='info' sx={{ mb: 4 }}>
          Confirme <strong>antes</strong> de entregar el paquete. Si el pedido se anuló, se lo avisamos acá.
        </Alert>

        <FormControlLabel
          control={<Switch checked={partial} onChange={e => setPartial(e.target.checked)} />}
          label='No se encontró todo'
          sx={{ mb: 3 }}
        />

        <div className='overflow-x-auto'>
          <table className={tableStyles.table}>
            <thead>
              <tr>
                <th>Prenda</th>
                <th>De dónde sale</th>
                <th>Pedido</th>
                <th>Envío</th>
              </tr>
            </thead>
            <tbody>
              {requested.map(item => (
                <tr key={item.id}>
                  <td>
                    <Typography variant='body2'>{itemLabel(item)}</Typography>
                  </td>
                  <td>
                    {/* El back descuenta primero de la bodega y solo toma de la
                        tienda lo que ahi no alcanza: decirlo evita que el
                        cajero busque la prenda donde no esta. */}
                    {item.fromWarehouse || item.fromSalesFloor ? (
                      <Box className='flex flex-wrap items-center gap-2'>
                        {!!item.fromWarehouse && (
                          <Chip label={`${item.fromWarehouse} de bodega`} size='small' variant='tonal' color='primary' />
                        )}
                        {!!item.fromSalesFloor && (
                          <Chip
                            label={`${item.fromSalesFloor} de tienda`}
                            size='small'
                            variant='tonal'
                            color='warning'
                          />
                        )}
                      </Box>
                    ) : (
                      <Typography variant='body2' color='text.secondary'>
                        —
                      </Typography>
                    )}
                  </td>
                  <td>
                    <Typography variant='body2'>{item.quantity}</Typography>
                  </td>
                  <td>
                    {partial ? (
                      <CustomTextField
                        type='number'
                        size='small'
                        placeholder='0'
                        value={quantities[item.id] || ''}
                        error={(quantities[item.id] ?? 0) > (item.quantity ?? 0)}
                        onChange={e =>
                          setQuantities(prev => ({ ...prev, [item.id]: parseInt(e.target.value, 10) || 0 }))
                        }
                        sx={{ width: '100px' }}
                        inputProps={{ min: 0, max: item.quantity }}
                      />
                    ) : (
                      <Typography variant='body2' className='font-medium'>
                        {item.quantity}
                      </Typography>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {deTienda > 0 && (
          <Alert severity='info' sx={{ mt: 3 }}>
            {deTienda === 1 ? 'Una prenda sale' : `${deTienda} prendas salen`} <strong>de la tienda</strong>: no había
            suficiente en la bodega. Búsquela ahí antes de despachar.
          </Alert>
        )}

        {isShort && !overRequested && (
          <Alert severity='warning' sx={{ mt: 3 }}>
            {totalToSend === 0
              ? 'No se envía nada: el pedido queda como no encontrado y la otra sucursal deberá informar al cliente.'
              : `Salen ${totalToSend} de ${totalRequested}. El motivo es obligatorio.`}
          </Alert>
        )}

        {partial && (
          <CustomTextField
            fullWidth
            multiline
            rows={2}
            label={isShort ? 'Motivo' : 'Nota (opcional)'}
            placeholder='No estaba en la sucursal'
            value={note}
            onChange={e => setNote(e.target.value)}
            sx={{ mt: 4 }}
          />
        )}
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} color='secondary' disabled={dispatchTransfer.isPending}>
          Volver
        </Button>
        <Button
          onClick={handleDispatch}
          variant='contained'
          disabled={!isValid || dispatchTransfer.isPending}
          startIcon={dispatchTransfer.isPending ? <CircularProgress size={16} /> : <i className='tabler-send' />}
        >
          {dispatchTransfer.isPending ? 'Despachando...' : totalToSend === 0 ? 'No se encontró' : 'Despachar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default DispatchRequestModal
