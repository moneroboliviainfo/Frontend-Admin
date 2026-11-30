'use client'

import { useState } from 'react'

import { useRouter } from 'next/navigation'

import Card from '@mui/material/Card'
import Chip from '@mui/material/Chip'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import CardHeader from '@mui/material/CardHeader'
import Box from '@mui/material/Box'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import MenuItem from '@mui/material/MenuItem'
import TablePagination from '@mui/material/TablePagination'
import Skeleton from '@mui/material/Skeleton'
import Alert from '@mui/material/Alert'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'

import CustomTextField from '@core/components/mui/TextField'
import LabelBatchDialog from '@/components/labels/LabelBatchDialog'
import PrintFormatButton from '@/components/PrintFormatButton'
import { isBluetoothAvailable } from '@/utils/bluetoothPrinter'
import { printDispatchNote, printDispatchNoteBluetooth } from '@/utils/receptionReceipt'
import { printDispatchNoteA4 } from '@/utils/a4Documents'
import DateRangeFilter, { emptyRange, rangeParams } from '@/components/filters/DateRangeFilter'
import type { DateRange } from '@/components/filters/DateRangeFilter'
import TransferSearchField, { transferSearchParams } from '@/components/filters/TransferSearchField'
import tableStyles from '@core/styles/table.module.css'
import { useBranchContext } from '@/contexts/BranchContext'
import { useDeclareBranchScope } from '@/contexts/BranchScopeContext'
import { useBranchTransfers } from '@/hooks/useBranchTransfers'
import type { BranchTransfer, BranchTransferStatus } from '@/types/api/branchTransfer'
import TransferDetailsModal from '@/views/Dashboard/central-warehouse/TransferDetailsModal'
import StageChip, { PendingReviewChip } from '@/views/Dashboard/central-warehouse/StageChip'
import {
  dispatchNoteOf,
  hasPendingReview,
  labelRowsOf,
  transferUnits
} from '@/views/Dashboard/central-warehouse/transfers'
import { prendas, variantes } from '@/views/Dashboard/central-warehouse/units'

// Los estados de una reposicion. not_found es "Rechazada": la central la atendio con todo en 0
const statuses: [BranchTransferStatus, string][] = [
  ['pending_dispatch', 'Esperando a la central'],
  ['in_transit', 'En camino'],
  ['received', 'Recibida'],
  ['not_found', 'Rechazada'],
  ['cancelled', 'Anulada'],
  ['lost', 'Perdida']
]

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString('es-BO') : '—')

// Solo consulta: atender, recibir y anular viven en sus pantallas (Por atender, Mi
// reposicion, Inventario → Envios de la central, Bodega Central → Envios)
const ReplenishmentHistoryTable = ({ isCentral }: { isCentral: boolean }) => {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [status, setStatus] = useState<BranchTransferStatus | 'all'>('all')
  const [todasLasSucursales, setTodasLasSucursales] = useState(true)
  const [rango, setRango] = useState<DateRange>(emptyRange)

  // Numero de reposicion: mientras hay uno, los demas filtros no se mandan
  const [search, setSearch] = useState('')

  // Reposicion cuyas etiquetas se imprimen en lote
  const [labelsOf, setLabelsOf] = useState<BranchTransfer | null>(null)
  const [details, setDetails] = useState<BranchTransfer | null>(null)

  const { selectedBranchId, selectedBranch } = useBranchContext()

  const router = useRouter()

  // Los faltantes de una reposicion se revisan en Bodega Central → Envios, que
  // es donde viven todas las acciones sobre la mercaderia (aca es solo
  // consulta). Se deja la lista de alla filtrada y el envio abierto, para no
  // tener que buscarlo entre todos
  // El remito y las etiquetas solo tienen sentido cuando ya salio mercaderia de
  // la bodega: antes no hay nada impreso que mandar, y una rechazada o anulada
  // no tiene prendas. Son las mismas reglas que en Bodega Central → Envios
  const yaSalio = (transfer: BranchTransfer) =>
    transfer.status === 'in_transit' || transfer.status === 'received'

  const revisarEnEnvios = (transfer: BranchTransfer) =>
    router.push(`/central-warehouse?tab=dispatches&review=${transfer.id}`)

  // Con "Todas" el selector de la navbar no cambia nada de lo que se ve: se oculta.
  // La tienda no tiene selector (su sucursal es fija): para ella queda lo que diga la ruta
  useDeclareBranchScope(!isCentral || !todasLasSucursales)

  // La tienda no manda branchId: el back resuelve la suya
  const { data, isLoading, isError } = useBranchTransfers({
    page,
    limit: pageSize,
    fromRequest: true,
    ...(search
      ? transferSearchParams(search)
      : {
          ...(status !== 'all' && { status }),
          ...(isCentral && !todasLasSucursales && selectedBranchId ? { branchId: selectedBranchId } : {}),
          ...rangeParams(rango)
        })
  })

  const transfers = data?.data || []
  const total = data?.meta?.total || 0

  return (
    <>
      <Card>
        <CardHeader
          title='Historial de reposiciones'
          subheader={
            isCentral
              ? 'Todas las reposiciones que pidieron las tiendas y cómo terminaron.'
              : 'Sus avisos anteriores. Lo que la central mandó se recibe en Inventario → Reposiciones de la central.'
          }
        />

        <Box className='flex flex-wrap items-center justify-end gap-4 px-6 pb-4'>
          <TransferSearchField
            value={search}
            onChange={valor => {
              setSearch(valor)
              setPage(1)
            }}
          />

          {isCentral && (
            <>
          {/* Por defecto se ven todas; al apagarlo manda la sucursal del
              selector de la navbar, que es el estado global de la app */}
          <FormControlLabel
            label='Todas las sucursales'
            control={
              <Switch
                checked={todasLasSucursales}
                disabled={!!search}
                onChange={e => {
                  setTodasLasSucursales(e.target.checked)
                  setPage(1)
                }}
              />
            }
          />
          {!todasLasSucursales && (
            <Chip
              label={selectedBranch?.name || 'Sin sucursal'}
              color={selectedBranch ? 'primary' : 'default'}
              size='small'
            />
          )}
            </>
          )}

          <DateRangeFilter
            value={rango}
            disabled={!!search}
            onChange={valor => {
              setRango(valor)
              setPage(1)
            }}
          />

          <CustomTextField
            select
            label='Estado'
            value={status}
            disabled={!!search}
            onChange={e => {
              setStatus(e.target.value as BranchTransferStatus | 'all')
              setPage(1)
            }}
            className='max-sm:is-full sm:is-[220px]'
          >
            <MenuItem value='all'>Todos</MenuItem>
            {statuses.map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </CustomTextField>
        </Box>

        <Divider />

        {isError ? (
          <Box sx={{ p: 4 }}>
            <Alert severity='error'>Error al cargar las reposiciones.</Alert>
          </Box>
        ) : isLoading ? (
          <Box sx={{ p: 6 }}>
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} height={48} sx={{ mb: 1 }} />
            ))}
          </Box>
        ) : transfers.length === 0 ? (
          <Box sx={{ p: 8, textAlign: 'center' }}>
            <Typography color='text.secondary'>
              {search ? `No hay ninguna reposición #${search}` : 'No hay reposiciones con esos filtros'}
            </Typography>
          </Box>
        ) : (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>Reposición</th>
                  {isCentral && <th>Tienda</th>}
                  <th>Estado</th>
                  <th>Pedida</th>
                  <th>Respuesta de la central</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {transfers.map(transfer => {
                  const sent = transfer.items.some(item => item.dispatchedQuantity !== null)
                  const answeredAt = transfer.dispatchedAt || transfer.notFoundAt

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
                          {sent
                            ? `${prendas(transferUnits(transfer))} en ${variantes(transfer.items.length)}`
                            : variantes(transfer.items.length)}
                        </Typography>
                      </td>
                      {isCentral && (
                        <td>
                          <Typography variant='body2'>{transfer.destinationBranch?.name || '—'}</Typography>
                        </td>
                      )}
                      <td>
                        <Box className='flex flex-wrap items-center gap-2'>
                          <StageChip transfer={transfer} />

                          {/* Llego con menos de lo que mando la central y nadie
                              lo reviso: sin esto se veia igual que una completa */}
                          {hasPendingReview(transfer) && <PendingReviewChip />}
                        </Box>
                      </td>
                      <td>
                        <Typography variant='body2'>{formatDate(transfer.requestedAt)}</Typography>
                        <Typography variant='caption' color='text.secondary'>
                          {transfer.requestedBy?.name || '—'}
                        </Typography>
                      </td>
                      <td>
                        <Typography variant='body2'>{formatDate(answeredAt)}</Typography>
                        {/* En una reposicion notFoundNote es la nota de la central, la haya rechazado o no */}
                        {transfer.notFoundNote && (
                          <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                            “{transfer.notFoundNote}”
                          </Typography>
                        )}
                      </td>
                      <td onClick={event => event.stopPropagation()}>
                        <Box className='flex items-center gap-1'>
                          <Tooltip title='Ver detalles'>
                            <IconButton size='small' onClick={() => setDetails(transfer)}>
                              <i className='tabler-eye' />
                            </IconButton>
                          </Tooltip>

                          {yaSalio(transfer) && (
                            <PrintFormatButton
                              mode='icon'
                              tooltip={
                                transfer.status === 'in_transit'
                                  ? 'Imprimir el remito que acompaña al paquete (rollo u hoja)'
                                  : 'Reimprimir el remito de esta reposición (rollo u hoja)'
                              }
                              onRoll={() => printDispatchNote(dispatchNoteOf(transfer))}
                              onA4={() => printDispatchNoteA4(dispatchNoteOf(transfer))}
                            />
                          )}

                          {yaSalio(transfer) && isBluetoothAvailable() && (
                            <Tooltip title='Remito desde el celular (por Bluetooth)'>
                              <IconButton
                                size='small'
                                onClick={() => printDispatchNoteBluetooth(dispatchNoteOf(transfer))}
                              >
                                <i className='tabler-bluetooth' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {yaSalio(transfer) && labelRowsOf(transfer).length > 0 && (
                            <Tooltip title='Imprimir las etiquetas de estas prendas'>
                              <IconButton size='small' onClick={() => setLabelsOf(transfer)}>
                                <i className='tabler-tags' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {isCentral && hasPendingReview(transfer) && (
                            <Tooltip title='Revisar los faltantes en Bodega Central → Reposiciones'>
                              <IconButton size='small' color='warning' onClick={() => revisarEnEnvios(transfer)}>
                                <i className='tabler-checkup-list' />
                              </IconButton>
                            </Tooltip>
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

      {/* Sin onAction: el detalle es de consulta */}
      {/* El mismo dialogo de Productos → Variantes: las dos salidas (driver de
          la PC y Bluetooth) y los cinco tamaños */}
      {labelsOf && (
        <LabelBatchDialog
          open
          onClose={() => setLabelsOf(null)}
          title={`Etiquetas de la reposición #${labelsOf.id}`}
          rows={labelRowsOf(labelsOf)}
          groupBy='product'
        />
      )}

      <TransferDetailsModal transfer={details} onClose={() => setDetails(null)} />
    </>
  )
}

export default ReplenishmentHistoryTable
