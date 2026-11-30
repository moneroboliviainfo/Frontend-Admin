'use client'

import { useState } from 'react'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Box from '@mui/material/Box'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Alert from '@mui/material/Alert'
import Snackbar from '@mui/material/Snackbar'

import tableStyles from '@core/styles/table.module.css'
import { useBranchTransfers } from '@/hooks/useBranchTransfers'
import type { BranchTransfer } from '@/types/api/branchTransfer'
import { itemLabel } from '@/views/Dashboard/central-warehouse/transfers'
import DispatchRequestModal from './DispatchRequestModal'

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString('es-BO') : '—')

const ToDispatchTable = () => {
  const [target, setTarget] = useState<BranchTransfer | null>(null)
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  // Pedidos que me hicieron otras tiendas: salen de MI tienda
  const { data, isLoading, isError } = useBranchTransfers({
    direction: 'outgoing',
    status: 'pending_dispatch',
    type: 'branch_request'
  })

  const transfers = data?.data || []

  return (
    <>
      <Card>
        <CardHeader
          title='Por enviar'
          subheader='Pedidos de otras sucursales. La prenda salió de la tienda al momento del pedido.'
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
            <Typography color='text.secondary'>No hay pedidos por despachar</Typography>
          </Box>
        ) : (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>Pedido</th>
                  <th>Lo pide</th>
                  <th>Para</th>
                  <th>Prendas</th>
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
                        {formatDate(transfer.requestedAt)}
                      </Typography>
                    </td>
                    <td>
                      <Typography variant='body2'>{transfer.destinationBranch?.name || '—'}</Typography>
                    </td>
                    <td>
                      <Typography variant='body2'>{transfer.customerName || 'Sin cliente'}</Typography>
                      {transfer.customerPhone && (
                        <Typography variant='caption' color='text.secondary'>
                          {transfer.customerPhone}
                        </Typography>
                      )}
                    </td>
                    <td>
                      {transfer.items.map(item => (
                        <Typography key={item.id} variant='body2'>
                          {item.quantity} × {itemLabel(item)}
                        </Typography>
                      ))}
                    </td>
                    <td>
                      <Button
                        variant='contained'
                        size='small'
                        startIcon={<i className='tabler-send' />}
                        onClick={() => setTarget(transfer)}
                      >
                        Despachar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <DispatchRequestModal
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

export default ToDispatchTable
