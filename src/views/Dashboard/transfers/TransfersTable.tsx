'use client'

// Una sola pantalla para TODOS los traslados y todos los roles, como
// recomienda el doc 15 §6.
//
// Hasta ahora lo mismo estaba repartido en cuatro pantallas (Bodega Central →
// Envíos, Reposiciones, Pedidos entre sucursales, Inventario → Envíos de la
// central) y había que saber de antemano en cuál mirar. Acá entran los tres
// tipos juntos: `GET /branch-transfers` sin `type` los devuelve todos, y cada
// fila ya viene con su `stage`, su `stageLabel` y sus `allowedActions`
// calculados por el back para quien está mirando.
//
// Por eso la pantalla es la misma para el cajero y para el admin: lo que
// cambia (qué filas ve y qué botones tiene) lo resuelve el backend.
//
// Qué distingue cada fila (doc 15 §6):
//   branch_request  + forCustomer   -> pedido para un cliente
//   branch_request  sin forCustomer -> pedido para la tienda
//   central_dispatch + replenishment-> reposición de la central
//   central_dispatch                -> envío de la central
//   central_return                  -> devolución a la central

import { useState } from 'react'

import { useRouter } from 'next/navigation'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Badge from '@mui/material/Badge'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import MenuItem from '@mui/material/MenuItem'
import TablePagination from '@mui/material/TablePagination'
import Skeleton from '@mui/material/Skeleton'
import Alert from '@mui/material/Alert'
import Snackbar from '@mui/material/Snackbar'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'

import CustomTextField from '@core/components/mui/TextField'
import tableStyles from '@core/styles/table.module.css'
import DateRangeFilter, { emptyRange, hasRange, rangeParams } from '@/components/filters/DateRangeFilter'
import type { DateRange } from '@/components/filters/DateRangeFilter'
import TransferSearchField, { transferSearchParams } from '@/components/filters/TransferSearchField'
import { useBranchContext } from '@/contexts/BranchContext'
import { useDeclareBranchScope } from '@/contexts/BranchScopeContext'
import { useBranchTransfers, usePendingCount } from '@/hooks/useBranchTransfers'
import { useUserRole } from '@/hooks/useUserRole'
import type { BranchTransfer, BranchTransferListParams } from '@/types/api/branchTransfer'
import StageChip, { PendingReviewChip } from '@/views/Dashboard/central-warehouse/StageChip'
import RequestPurposeChip from '@/views/Dashboard/central-warehouse/RequestPurposeChip'
import TransferDetailsModal from '@/views/Dashboard/central-warehouse/TransferDetailsModal'
import TransferActionsModal from '@/views/Dashboard/central-warehouse/TransferActionsModal'
import ReceiveTransferModal from '@/views/Dashboard/receptions/ReceiveTransferModal'
import AttendReplenishmentModal from '@/views/Dashboard/replenishments/AttendReplenishmentModal'
import { canDo, hasPendingReview, isRestockRequest, transferUnits } from '@/views/Dashboard/central-warehouse/transfers'
import { prendas, variantes } from '@/views/Dashboard/central-warehouse/units'

type ActionKind = 'cancel' | 'mark-lost' | 'review'

// Cada chip es una consulta distinta, con los filtros que ya existen en el
// endpoint. `badge` toma el contador de pending-count que le corresponde
type Vista = {
  id: string
  label: string
  params: BranchTransferListParams
  badge?: 'toReceive' | 'toDispatch' | 'replenishmentsPending' | 'pendingReview' | 'awaitingPickup' | 'pendingRefunds'
}

const VISTAS: Vista[] = [
  { id: 'all', label: 'Todos', params: {} },
  { id: 'to-receive', label: 'Por recibir', params: { direction: 'incoming', status: 'in_transit' }, badge: 'toReceive' },
  { id: 'to-dispatch', label: 'Por despachar', params: { status: 'pending_dispatch' }, badge: 'toDispatch' },
  { id: 'customer', label: 'Pedidos de clientes', params: { forCustomer: true } },
  { id: 'branch', label: 'Pedidos de la tienda', params: { forCustomer: false } },
  { id: 'dispatch', label: 'Envíos de la central', params: { type: 'central_dispatch', replenishment: false } },
  { id: 'replenishment', label: 'Reposiciones', params: { replenishment: true } },
  { id: 'return', label: 'Devoluciones', params: { type: 'central_return' } },
  { id: 'awaiting', label: 'Esperando al cliente', params: { awaitingPickup: true }, badge: 'awaitingPickup' },
  { id: 'refund', label: 'Devolución pendiente', params: { pendingRefund: true }, badge: 'pendingRefunds' },
  {
    id: 'review',
    label: 'Por revisar',
    params: { discrepancyStatus: 'pending_review' },
    badge: 'pendingReview'
  }
]

const ESTADOS: [NonNullable<BranchTransferListParams['status']>, string][] = [
  ['pending_payment', 'Esperando el pago'],
  ['pending_dispatch', 'Por despachar'],
  ['in_transit', 'En camino'],
  ['received', 'Recibido'],
  ['not_found', 'No encontrado'],
  ['lost', 'Perdido'],
  ['cancelled', 'Anulado']
]

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString('es-BO') : '—')

// El nombre de la fila: es lo que reemplaza a "saber en qué pantalla estoy"
const tipoDe = (transfer: BranchTransfer): string => {
  if (transfer.type === 'central_return') return 'Devolución a la central'
  if (transfer.type === 'central_dispatch') return transfer.replenishment ? 'Reposición' : 'Envío de la central'

  return isRestockRequest(transfer) ? 'Pedido de la tienda' : 'Pedido de un cliente'
}

const TransfersTable = () => {
  const router = useRouter()
  const { isAdminLike } = useUserRole()
  const { selectedBranch, selectedBranchId } = useBranchContext()

  const [vista, setVista] = useState('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [status, setStatus] = useState<'all' | NonNullable<BranchTransferListParams['status']>>('all')
  const [direction, setDirection] = useState<'all' | 'incoming' | 'outgoing'>('all')
  const [rango, setRango] = useState<DateRange>(emptyRange)
  const [search, setSearch] = useState('')

  const [details, setDetails] = useState<BranchTransfer | null>(null)
  const [toReceive, setToReceive] = useState<BranchTransfer | null>(null)
  const [toAttend, setToAttend] = useState<number | null>(null)
  const [action, setAction] = useState<{ kind: ActionKind; transfer: BranchTransfer } | null>(null)
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  const vistaActual = VISTAS.find(v => v.id === vista) || VISTAS[0]

  // Solo el admin elige sucursal: la del cajero la resuelve el back y su
  // `branchId` se ignora (doc 15 §6)
  const branchId = isAdminLike ? (selectedBranchId ?? undefined) : undefined

  useDeclareBranchScope(isAdminLike)

  // `direction` solo filtra cuando hay una sucursal de referencia: para el
  // cajero es la suya, para el admin la del selector
  const puedeFiltrarDireccion = !isAdminLike || !!branchId

  const { data, isLoading, isError } = useBranchTransfers(
    search
      ? { page, limit: pageSize, ...transferSearchParams(search) }
      : {
          page,
          limit: pageSize,
          ...vistaActual.params,
          ...(branchId ? { branchId } : {}),
          ...(status !== 'all' ? { status } : {}),
          ...(direction !== 'all' && puedeFiltrarDireccion ? { direction } : {}),
          ...rangeParams(rango)
        }
  )

  const { data: pendientes } = usePendingCount(branchId)

  const transfers = data?.data || []
  const total = data?.meta?.total || 0

  const cambiarVista = (id: string) => {
    setVista(id)
    setStatus('all')
    setPage(1)
  }

  const abrirAccion = (kind: ActionKind, transfer: BranchTransfer) => {
    setDetails(null)
    setAction({ kind, transfer })
  }

  // Lo que todavía vive en su pantalla: en vez de repetir el diálogo acá (y
  // tener dos versiones que se van separando), se lleva al lugar que ya lo
  // resuelve. Ver el detalle de cada caso en las notas de abajo
  const irA = (ruta: string) => router.push(ruta)

  return (
    <>
      <Card>
        <CardHeader
          title='Traslados'
          subheader='Todo lo que se mueve entre la bodega central y las tiendas: envíos, reposiciones, pedidos y devoluciones.'
        />

        {/* Los chips son los filtros que ya acepta el endpoint; los números,
            los de pending-count */}
        <Box className='flex flex-wrap items-center gap-2 px-6 pb-4'>
          {VISTAS.map(opcion => {
            const count = opcion.badge ? (pendientes?.[opcion.badge] ?? 0) : 0

            return (
              <Badge key={opcion.id} badgeContent={count} color='warning' invisible={count === 0}>
                <Chip
                  label={opcion.label}
                  size='small'
                  color={vista === opcion.id ? 'primary' : 'default'}
                  variant={vista === opcion.id ? 'filled' : 'outlined'}
                  disabled={!!search}
                  onClick={() => cambiarVista(opcion.id)}
                />
              </Badge>
            )
          })}
        </Box>

        <Box className='flex flex-wrap items-center justify-end gap-4 px-6 pb-4'>
          <TransferSearchField
            value={search}
            onChange={valor => {
              setSearch(valor)
              setPage(1)
            }}
          />

          {puedeFiltrarDireccion && (
            <CustomTextField
              select
              label='Dirección'
              value={direction}
              disabled={!!search}
              onChange={e => {
                setDirection(e.target.value as 'all' | 'incoming' | 'outgoing')
                setPage(1)
              }}
              className='max-sm:is-full sm:is-[170px]'
            >
              <MenuItem value='all'>Todas</MenuItem>
              <MenuItem value='incoming'>Entrantes</MenuItem>
              <MenuItem value='outgoing'>Salientes</MenuItem>
            </CustomTextField>
          )}

          <DateRangeFilter
            value={rango}
            onChange={valor => {
              setRango(valor)
              setPage(1)
            }}
            disabled={!!search}
          />

          <CustomTextField
            select
            label='Estado'
            value={status}
            disabled={!!search}
            helperText={search ? 'Buscando por número' : undefined}
            onChange={e => {
              setStatus(e.target.value as typeof status)
              setPage(1)
            }}
            className='max-sm:is-full sm:is-[200px]'
          >
            <MenuItem value='all'>Todos</MenuItem>
            {ESTADOS.map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </CustomTextField>
        </Box>

        {isAdminLike && (
          <Box sx={{ px: 6, pb: 4 }}>
            <Typography variant='caption' color='text.secondary'>
              {branchId
                ? `Mostrando los traslados de ${selectedBranch?.name || 'la sucursal elegida'}. Quite la sucursal del selector para verlos todos.`
                : 'Mostrando los traslados de todas las sucursales.'}
            </Typography>
          </Box>
        )}

        <Divider />

        {isError ? (
          <Box sx={{ p: 4 }}>
            <Alert severity='error'>Error al cargar los traslados.</Alert>
          </Box>
        ) : isLoading ? (
          <Box sx={{ p: 6 }}>
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} height={48} sx={{ mb: 1 }} />
            ))}
          </Box>
        ) : transfers.length === 0 ? (
          <Box sx={{ p: 8, textAlign: 'center' }}>
            <Typography color='text.secondary'>
              {search
                ? `No se encontró el traslado #${search}`
                : hasRange(rango)
                  ? 'No hay traslados en ese rango de fechas'
                  : 'No hay traslados con esos filtros'}
            </Typography>
          </Box>
        ) : (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>Traslado</th>
                  <th>Tipo</th>
                  <th>De → Para</th>
                  <th>Estado</th>
                  <th>Pedido el</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map(transfer => {
                  const pendingReview = hasPendingReview(transfer)
                  const esDevolucion = transfer.type === 'central_return'
                  const esReposicion = !!transfer.replenishment

                  return (
                    <tr
                      key={transfer.id}
                      onClick={() => setDetails(transfer)}
                      style={{ cursor: 'pointer' }}
                      className='hover:bg-[var(--mui-palette-action-hover)]'
                    >
                      <td>
                        <Typography variant='body2' className='font-medium'>
                          #{transfer.id}
                        </Typography>
                        <Typography variant='caption' color='text.secondary'>
                          {prendas(transferUnits(transfer))} en {variantes(transfer.items.length)}
                        </Typography>
                      </td>

                      <td>
                        <Typography variant='body2'>{tipoDe(transfer)}</Typography>
                        {transfer.customerName && (
                          <Typography variant='caption' color='text.secondary'>
                            {transfer.customerName}
                          </Typography>
                        )}
                      </td>

                      <td>
                        <Typography variant='body2'>
                          {transfer.sourceBranch?.name || 'Bodega central'} →{' '}
                          {transfer.destinationBranch?.name || '—'}
                        </Typography>
                      </td>

                      <td>
                        <Box className='flex flex-wrap items-center gap-2'>
                          <StageChip transfer={transfer} />
                          <RequestPurposeChip transfer={transfer} />
                          {pendingReview && <PendingReviewChip />}
                        </Box>
                      </td>

                      <td>
                        <Typography variant='body2'>{formatDate(transfer.requestedAt)}</Typography>
                        <Typography variant='caption' color='text.secondary'>
                          {transfer.requestedBy?.name || '—'}
                        </Typography>
                      </td>

                      <td onClick={event => event.stopPropagation()}>
                        <Box className='flex flex-wrap items-center gap-1'>
                          {/* Los botones salen de allowedActions, que el back
                              calcula para quien mira: no se deciden acá */}
                          {canDo(transfer, 'receive', false) && (
                            <Button
                              variant='contained'
                              size='small'
                              startIcon={<i className='tabler-package-import' />}
                              onClick={() => setToReceive(transfer)}
                            >
                              Recibir
                            </Button>
                          )}

                          {canDo(transfer, 'attend', false) && (
                            <Button
                              variant='contained'
                              size='small'
                              startIcon={<i className='tabler-truck-delivery' />}
                              onClick={() => setToAttend(transfer.id)}
                            >
                              Atender
                            </Button>
                          )}

                          {/* Despachar un pedido de otra tienda se decide línea
                              por línea: ese formulario vive en Inventario */}
                          {canDo(transfer, 'dispatch', false) && (
                            <Button size='small' variant='tonal' onClick={() => irA('/receptions')}>
                              Despachar
                            </Button>
                          )}

                          {/* La venta de retiro descuenta el anticipo: se hace
                              en el POS, enlazando el pedido */}
                          {canDo(transfer, 'pickupInPos', false) && (
                            <Button size='small' variant='tonal' onClick={() => irA('/sales/instore')}>
                              Retirar en POS
                            </Button>
                          )}

                          {/* Cobrar el QR y devolver la plata necesitan la caja
                              abierta: viven en las pantallas de la tienda */}
                          {canDo(transfer, 'generateQr', false) && (
                            <Button size='small' variant='tonal' onClick={() => irA('/branch-requests')}>
                              Cobrar QR
                            </Button>
                          )}

                          {canDo(transfer, 'refund', false) && (
                            <Button size='small' variant='tonal' color='warning' onClick={() => irA('/receptions')}>
                              Devolver
                            </Button>
                          )}

                          {canDo(transfer, 'markNotPickedUp', false) && (
                            <Button size='small' color='secondary' onClick={() => irA('/receptions')}>
                              No retirado
                            </Button>
                          )}

                          <Tooltip title='Ver detalles'>
                            <IconButton size='small' onClick={() => setDetails(transfer)}>
                              <i className='tabler-eye' />
                            </IconButton>
                          </Tooltip>

                          {canDo(transfer, 'cancel', false) && (
                            <Tooltip title={esDevolucion ? 'Anular la devolución' : 'Anular'}>
                              <IconButton
                                size='small'
                                color='secondary'
                                onClick={() => abrirAccion('cancel', transfer)}
                              >
                                <i className='tabler-ban' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {canDo(transfer, 'markLost', false) && (
                            <Tooltip title='Marcar perdido: no está en ningún lado'>
                              <IconButton size='small' color='error' onClick={() => abrirAccion('mark-lost', transfer)}>
                                <i className='tabler-alert-triangle' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {canDo(transfer, 'review', pendingReview) && (
                            <Tooltip title='Revisar faltantes'>
                              <IconButton
                                size='small'
                                color='warning'
                                onClick={() => abrirAccion('review', transfer)}
                              >
                                <i className='tabler-checkup-list' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {/* Agregar o quitar variantes de una reposición
                              propia todavía sin atender */}
                          {esReposicion && canDo(transfer, 'addVariants', false) && (
                            <Button size='small' variant='tonal' onClick={() => irA('/replenishments')}>
                              Editar
                            </Button>
                          )}
                        </Box>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <Divider />

        <TablePagination
          component='div'
          count={total}
          page={page - 1}
          onPageChange={(_, newPage) => setPage(newPage + 1)}
          rowsPerPage={pageSize}
          onRowsPerPageChange={e => {
            setPageSize(parseInt(e.target.value, 10))
            setPage(1)
          }}
          rowsPerPageOptions={[10, 25, 50]}
          labelRowsPerPage='Filas por página'
        />
      </Card>

      <TransferDetailsModal
        transfer={details}
        onClose={() => setDetails(null)}
        onAction={kind => details && abrirAccion(kind, details)}
      />

      <TransferActionsModal
        action={action}
        onClose={() => setAction(null)}
        showMessage={(message, severity) => setSnackbar({ message, severity })}
      />

      <ReceiveTransferModal
        transfer={toReceive}
        onClose={() => setToReceive(null)}
        showMessage={(message, severity) => setSnackbar({ message, severity })}
      />

      {toAttend && (
        <AttendReplenishmentModal
          transferId={toAttend}
          onClose={() => setToAttend(null)}
          showMessage={(message, severity) => setSnackbar({ message, severity })}
        />
      )}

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

export default TransfersTable
