'use client'

import { useState } from 'react'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Alert from '@mui/material/Alert'
import Snackbar from '@mui/material/Snackbar'

import tableStyles from '@core/styles/table.module.css'
import { useBranchTransfers } from '@/hooks/useBranchTransfers'
import type { BranchTransfer, BranchTransferItem } from '@/types/api/branchTransfer'
import { isRestockRequest } from '@/views/Dashboard/central-warehouse/transfers'
import NotPickedUpModal from './NotPickedUpModal'

const itemLabel = (item: BranchTransferItem) => {
  const productColor = item.variant?.productColor

  return `${productColor?.product?.name || 'Producto'} · ${productColor?.color?.name || ''} · Talla ${
    item.variant?.size?.name || ''
  }`
}

// Los plazos los fija el back al recibir: no se recalculan desde receivedAt
const formatDay = (value: string | null) => (value ? new Date(value).toLocaleDateString('es-BO') : '—')

const money = (value: string | null) => `Bs ${Number(value ?? 0).toFixed(2)}`

const AwaitingPickupTable = () => {
  const [target, setTarget] = useState<BranchTransfer | null>(null)
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  const { data, isLoading, isError } = useBranchTransfers({ awaitingPickup: true })

  // Lo pedido para la sucursal no espera a nadie: ya esta en el stock de la tienda
  const transfers = (data?.data || []).filter(transfer => !isRestockRequest(transfer))

  return (
    <>
      <Card>
        <CardHeader
          title='Pedidos Para Entregar'
          subheader='Pedidos recibidos y apartados a la espera de su cliente. Verifique el documento antes de entregar.'
        />

        <Divider />

        {isError ? (
          <Box sx={{ p: 4 }}>
            <Alert severity='error'>Error al cargar los pedidos.</Alert>
          </Box>
        ) : isLoading ? (
          <Box sx={{ p: 6 }}>
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} height={48} sx={{ mb: 1 }} />
            ))}
          </Box>
        ) : transfers.length === 0 ? (
          <Box sx={{ p: 8, textAlign: 'center' }}>
            <Typography color='text.secondary'>No hay pedidos esperando</Typography>
          </Box>
        ) : (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>Pedido</th>
                  <th>Cliente</th>
                  <th>Prendas</th>
                  <th>Cobro</th>
                  <th>Plazos</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map(transfer => (
                  <tr key={transfer.id}>
                    <td>
                      <Typography variant='body2' className='font-medium'>
                        #{transfer.id}
                      </Typography>
                      <Typography variant='caption' color='text.secondary'>
                        de {transfer.sourceBranch?.name || '—'}
                      </Typography>
                    </td>
                    <td>
                      <Typography variant='body2'>{transfer.customerName || 'Sin nombre'}</Typography>
                      {transfer.customerPhone && (
                        <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                          {transfer.customerPhone}
                        </Typography>
                      )}
                      {/* El CI se pide para cotejar el documento al momento del retiro */}
                      {transfer.customerCi && (
                        <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                          CI {transfer.customerCi}
                        </Typography>
                      )}
                    </td>
                    <td>
                      {transfer.items.map(item => (
                        <Typography key={item.id} variant='body2'>
                          {item.receivedQuantity ?? item.quantity} × {itemLabel(item)}
                        </Typography>
                      ))}
                    </td>
                    <td>
                      {transfer.advanceAmount ? (
                        <>
                          <Typography variant='body2'>{money(transfer.advanceAmount)}</Typography>
                          <Chip
                            label={
                              transfer.advanceForfeited
                                ? 'Anticipo perdido'
                                : transfer.advancePaidAt
                                  ? 'Pagado al pedir'
                                  : 'Esperando pago'
                            }
                            size='small'
                            variant='tonal'
                            color={transfer.advanceForfeited ? 'error' : transfer.advancePaidAt ? 'success' : 'warning'}
                          />
                        </>
                      ) : (
                        <Typography variant='body2' color='text.secondary'>
                          Paga al retirar
                        </Typography>
                      )}
                    </td>
                    <td>
                      {/* Un solo plazo: `holdUntil` trae la misma fecha y
                          quedo por compatibilidad (doc 15 §4.6) */}
                      <Chip
                        label={`Retira hasta ${formatDay(transfer.pickupDeadline)}`}
                        size='small'
                        variant='tonal'
                        color='warning'
                      />
                      <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 1 }}>
                        Apartado para él hasta esa fecha
                      </Typography>
                    </td>
                    <td>
                      <Button size='small' color='secondary' onClick={() => setTarget(transfer)}>
                        No retirado
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <NotPickedUpModal
        transfer={target}
        onClose={() => setTarget(null)}
        showMessage={(message, severity) => setSnackbar({ message, severity })}
      />

      <Snackbar
        open={!!snackbar}
        autoHideDuration={5000}
        onClose={() => setSnackbar(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar?.severity} onClose={() => setSnackbar(null)} variant='filled'>
          {snackbar?.message}
        </Alert>
      </Snackbar>
    </>
  )
}

export default AwaitingPickupTable
