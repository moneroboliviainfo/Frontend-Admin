'use client'

import { useEffect, useRef, useState } from 'react'

import { useSearchParams } from 'next/navigation'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import MenuItem from '@mui/material/MenuItem'
import TablePagination from '@mui/material/TablePagination'
import Skeleton from '@mui/material/Skeleton'
import Alert from '@mui/material/Alert'
import Snackbar from '@mui/material/Snackbar'
import IconButton from '@mui/material/IconButton'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Tooltip from '@mui/material/Tooltip'

import CustomTextField from '@core/components/mui/TextField'
import DateRangeFilter, { emptyRange, hasRange, rangeParams } from '@/components/filters/DateRangeFilter'
import type { DateRange } from '@/components/filters/DateRangeFilter'
import TransferSearchField, { transferSearchParams } from '@/components/filters/TransferSearchField'
import tableStyles from '@core/styles/table.module.css'
import TransferActionsModal from './TransferActionsModal'
import { isBluetoothAvailable } from '@/utils/bluetoothPrinter'
import { printDispatchNote, printDispatchNoteBluetooth } from '@/utils/receptionReceipt'
import { printDispatchNoteA4 } from '@/utils/a4Documents'
import PrintFormatButton from '@/components/PrintFormatButton'
import TransferDetailsModal from './TransferDetailsModal'
import StageChip, { PendingReviewChip } from './StageChip'
import LabelBatchDialog from '@/components/labels/LabelBatchDialog'
import { canDo, dispatchNoteOf, hasPendingReview, labelRowsOf, transferUnits } from './transfers'
import { prendas, variantes } from './units'
import { useBranchContext } from '@/contexts/BranchContext'
import { useDeclareBranchScope } from '@/contexts/BranchScopeContext'
import { useBranchTransfer, useBranchTransfers, useCentralWarehouse } from '@/hooks/useBranchTransfers'
import { useCentralWarehouseAlerts } from '@/hooks/useCentralWarehouseAlerts'
import type { BranchTransfer } from '@/types/api/branchTransfer'

type ActionKind = 'cancel' | 'mark-lost' | 'review'

// Solo lo que salio de verdad de la bodega. Sin "Todos" a proposito: el listado acepta un
// solo status, y "todos" traeria tambien las reposiciones sin atender (pending_dispatch) y
// las rechazadas (not_found), que son pedidos y viven en el menu Reposiciones
type DispatchStatus = 'in_transit' | 'received' | 'lost' | 'cancelled'

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString('es-BO') : '—')

const DispatchHistoryTable = () => {
  // `?review=<id>`: se llega desde el historial de reposiciones para revisar
  // los faltantes de ese envio. Se entra con la lista ya filtrada a lo que
  // tiene faltantes y con ese envio abierto, para no buscarlo a mano
  const searchParams = useSearchParams()
  const reviewId = Number(searchParams.get('review')) || null

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [status, setStatus] = useState<DispatchStatus>(reviewId ? 'received' : 'in_transit')

  // Solo los que llegaron con menos de lo enviado y nadie reviso. El back solo
  // los marca cuando el envio esta cerrado, y un envio de la bodega se cierra
  // al recibirse: por eso con esto prendido el estado queda en "Recibidos"
  const [soloFaltantes, setSoloFaltantes] = useState(!!reviewId)

  // Las reposiciones son envios igual (la tienda los pidio), por eso viven en
  // esta misma lista con su chip. Esto deja ver solo esas
  const [soloReposiciones, setSoloReposiciones] = useState(!!reviewId)

  const [rango, setRango] = useState<DateRange>(emptyRange)

  // Numero de traslado: mientras hay uno, los demas filtros no se mandan
  const [search, setSearch] = useState('')

  // El contador de faltantes es de todas las sucursales, y esta es la vista de
  // la bodega: arranca mostrando todo lo que salio de ella
  const [showAll, setShowAll] = useState(true)
  const [details, setDetails] = useState<BranchTransfer | null>(null)

  // Envio cuyas etiquetas se van a imprimir en lote
  const [labelsOf, setLabelsOf] = useState<BranchTransfer | null>(null)
  const [action, setAction] = useState<{ kind: ActionKind; transfer: BranchTransfer } | null>(null)
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  const { data: warehouse, isError: isWarehouseError } = useCentralWarehouse()

  // El destino es la sucursal de la navbar. No hay filtro por destino en el endpoint:
  // se cambia la perspectiva de la consulta a "lo que le llego a esa sucursal".
  const { selectedBranch } = useBranchContext()

  // Con una sucursal: lo que le llego desde la bodega. Sin ninguna: todo lo que salio de la bodega.
  const perspective =
    selectedBranch && !showAll
      ? { branchId: selectedBranch.id, direction: 'incoming' as const }
      : { branchId: warehouse?.id, direction: 'outgoing' as const }

  const isFilteredByBranch = !!selectedBranch && !showAll

  // Con "Ver todas" el selector de la navbar no cambia nada de lo que se ve: se oculta
  useDeclareBranchScope(!showAll)

  const { data, isLoading, isError } = useBranchTransfers(
    {
      page,
      limit: pageSize,
      ...perspective,

      // Los pedidos entre tiendas no pasan por la bodega: viven en Pedidos entre sucursales
      type: 'replenishment',
      ...(search
        ? transferSearchParams(search)
        : {
            status,
            ...(soloFaltantes ? { discrepancyStatus: 'pending_review' as const } : {}),

            // Omitido = reposiciones y envios propios juntos. Mandar `false` seria
            // "sin reposiciones", que no es lo que pide el switch apagado
            ...(soloReposiciones ? { fromRequest: true } : {}),
            ...rangeParams(rango)
          })
    },
    !!warehouse?.id
  )

  const transfers = data?.data || []
  const total = data?.meta?.total || 0

  const { pendingReview } = useCentralWarehouseAlerts()

  // El contador del aviso es de todas las sucursales: si se esta mirando una
  // sola, el atajo todavia tiene algo que hacer
  const isShowingReviewable = soloFaltantes && (showAll || !selectedBranch)

  const showReviewable = () => {
    setSoloFaltantes(true)
    setStatus('received')
    setShowAll(true)
    setPage(1)
  }

  // Se trae por id: puede no estar en la pagina que se cargo
  const { data: fromUrl } = useBranchTransfer(reviewId)

  // Una sola vez: si se cierra el detalle, no se vuelve a abrir solo
  const abierto = useRef(false)

  useEffect(() => {
    if (!fromUrl || abierto.current) return

    abierto.current = true
    setDetails(fromUrl)
  }, [fromUrl])

  const openAction = (kind: ActionKind, transfer: BranchTransfer) => {
    setDetails(null)
    setAction({ kind, transfer })
  }

  if (isWarehouseError) {
    return (
      <Card>
        <Box sx={{ p: 4 }}>
          <Alert severity='error'>
            No se pudo acceder a la bodega central. Verifique que su usuario tenga permiso (ADMIN o SUPERVISOR).
          </Alert>
        </Box>
      </Card>
    )
  }

  return (
    <>
      <Card>
        <CardHeader
          title={
            isFilteredByBranch ? `Reposiciones a ${selectedBranch.name}` : 'Reposiciones de la bodega'
          }
          subheader='Todo lo que la bodega le manda a una tienda. En camino se puede anular o marcar perdida; una vez recibida, ya no.'
        />

        <Box className='flex flex-wrap items-center justify-end gap-4 px-6 pb-4'>
          <TransferSearchField
            value={search}
            onChange={valor => {
              setSearch(valor)
              setPage(1)
            }}
          />

          <FormControlLabel
            control={
              <Switch
                checked={showAll}
                onChange={e => {
                  setShowAll(e.target.checked)
                  setPage(1)
                }}
              />
            }
            label='Todas las sucursales'
          />

          <Tooltip title='Los que llegaron con menos de lo enviado y nadie revisó todavía' arrow>
            <FormControlLabel
              control={
                <Switch
                  checked={soloFaltantes}
                  disabled={!!search}
                  onChange={e => {
                    setSoloFaltantes(e.target.checked)

                    // Un envio de la bodega recien queda con faltantes cuando la
                    // tienda lo recibe: en cualquier otro estado la lista saldria
                    // vacia y pareceria que no hay ninguno
                    if (e.target.checked) setStatus('received')
                    setPage(1)
                  }}
                />
              }
              label='Solo con faltantes'
            />
          </Tooltip>

          <Tooltip title='Las que salieron porque la tienda avisó que le faltaba, no por decisión de la bodega' arrow>
            <FormControlLabel
              control={
                <Switch
                  checked={soloReposiciones}
                  disabled={!!search}
                  onChange={e => {
                    setSoloReposiciones(e.target.checked)
                    setPage(1)
                  }}
                />
              }
              label='Solo por aviso'
            />
          </Tooltip>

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
            disabled={soloFaltantes || !!search}
            helperText={soloFaltantes && !search ? 'Los faltantes se revisan ya recibidos' : undefined}
            onChange={e => {
              setStatus(e.target.value as DispatchStatus)
              setPage(1)
            }}
            className='max-sm:is-full sm:is-[220px]'
          >
            <MenuItem value='in_transit'>En camino</MenuItem>
            <MenuItem value='received'>Recibidos</MenuItem>
            <MenuItem value='lost'>Perdidos</MenuItem>
            <MenuItem value='cancelled'>Anulados</MenuItem>
          </CustomTextField>
        </Box>

        {/* El conteo es de todas las sucursales: el atajo prende "solo con
            faltantes" y "ver todas" para que la lista coincida con el numero */}
        {pendingReview > 0 && (
          <Box sx={{ px: 6, pb: 4 }}>
            <Alert
              severity='warning'
              action={
                !isShowingReviewable && (
                  <Button color='inherit' size='small' onClick={showReviewable}>
                    Revisar
                  </Button>
                )
              }
            >
              {pendingReview === 1
                ? '1 reposición llegó con menos de lo enviado y falta revisarla.'
                : `${pendingReview} reposiciones llegaron con menos de lo enviado y falta revisarlas.`}
            </Alert>
          </Box>
        )}

        <Divider />

        {isError ? (
          <Box sx={{ p: 4 }}>
            <Alert severity='error'>Error al cargar las reposiciones.</Alert>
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
                ? `No hay ningún envío de la bodega con el número #${search}`
                : hasRange(rango)
                ? 'No hay reposiciones en ese rango de fechas'
                : soloFaltantes
                ? 'No hay reposiciones con faltantes sin revisar'
                : soloReposiciones
                  ? 'No hay reposiciones por aviso en ese estado'
                  : isFilteredByBranch
                    ? `No hay envíos a ${selectedBranch.name} en ese estado`
                    : 'No hay reposiciones en ese estado'}
            </Typography>
          </Box>
        ) : (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>Envío</th>
                  {!isFilteredByBranch && <th>Destino</th>}
                  <th>Estado</th>
                  <th>Despachado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map(transfer => {
                  const units = transferUnits(transfer)
                  const pendingReview = hasPendingReview(transfer)
                  const inTransit = transfer.status === 'in_transit'

                  // Recibido tambien se imprime: el remito es el respaldo de lo
                  // que la bodega mando, y se pide despues (para archivarlo, o
                  // para cotejarlo cuando llego con faltantes). Anulado y
                  // perdido quedan afuera: ahi el papel diria que algo salio
                  const canPrintNote = inTransit || transfer.status === 'received'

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
                          {prendas(units)} en {variantes(transfer.items.length)}
                        </Typography>
                      </td>
                      {!isFilteredByBranch && (
                        <td>
                          <Typography variant='body2'>{transfer.destinationBranch?.name || '—'}</Typography>
                        </td>
                      )}
                      <td>
                        <Box className='flex flex-wrap items-center gap-2'>
                          <StageChip transfer={transfer} />
                          {/* Una reposicion atendida es un envio mas: solo se marca de donde vino */}
                          {transfer.fromRequest && (
                            <Chip label='Por aviso' size='small' variant='outlined' color='secondary' />
                          )}
                          {pendingReview && <PendingReviewChip />}
                        </Box>
                      </td>
                      <td>
                        <Typography variant='body2'>{formatDate(transfer.dispatchedAt)}</Typography>
                        <Typography variant='caption' color='text.secondary'>
                          {transfer.dispatchedBy?.name || '—'}
                        </Typography>
                      </td>
                      <td onClick={event => event.stopPropagation()}>
                        <Box className='flex items-center gap-1'>
                          <Tooltip title='Ver detalles'>
                            <IconButton size='small' onClick={() => setDetails(transfer)}>
                              <i className='tabler-eye' />
                            </IconButton>
                          </Tooltip>

                          {canPrintNote && (
                            <PrintFormatButton
                              mode='icon'
                              tooltip={
                                inTransit
                                  ? 'Imprimir el remito que acompaña al paquete (rollo u hoja)'
                                  : 'Reimprimir el remito de esta reposición (rollo u hoja)'
                              }
                              onRoll={() => printDispatchNote(dispatchNoteOf(transfer))}
                              onA4={() => printDispatchNoteA4(dispatchNoteOf(transfer))}
                            />
                          )}
                          {canPrintNote && labelRowsOf(transfer).length > 0 && (
                            <Tooltip title='Imprimir las etiquetas de estas prendas'>
                              <IconButton size='small' onClick={() => setLabelsOf(transfer)}>
                                <i className='tabler-tags' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {canPrintNote && isBluetoothAvailable() && (
                            <Tooltip title='Remito desde el celular (por Bluetooth)'>
                              <IconButton size='small' onClick={() => printDispatchNoteBluetooth(dispatchNoteOf(transfer))}>
                                <i className='tabler-bluetooth' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {canDo(transfer, 'cancel', inTransit) && (
                            <Tooltip title='Anular: volvió a la bodega'>
                              <IconButton size='small' color='secondary' onClick={() => openAction('cancel', transfer)}>
                                <i className='tabler-ban' />
                              </IconButton>
                            </Tooltip>
                          )}
                          {canDo(transfer, 'markLost', inTransit) && (
                            <Tooltip title='Marcar perdido: no está en ningún lado'>
                              <IconButton size='small' color='error' onClick={() => openAction('mark-lost', transfer)}>
                                <i className='tabler-alert-triangle' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {canDo(transfer, 'review', pendingReview) && (
                            <Tooltip title='Revisar faltantes'>
                              <IconButton size='small' color='warning' onClick={() => openAction('review', transfer)}>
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

      {/* El mismo dialogo de Productos → Variantes: las dos salidas (driver de
          la PC y Bluetooth) y los cinco tamaños, con las prendas del envio */}
      {labelsOf && (
        <LabelBatchDialog
          open
          onClose={() => setLabelsOf(null)}
          title={`Etiquetas del envío #${labelsOf.id}`}
          rows={labelRowsOf(labelsOf)}
          groupBy='product'
        />
      )}

      <TransferDetailsModal
        transfer={details}
        onClose={() => setDetails(null)}
        onAction={kind => details && openAction(kind, details)}
      />

      <TransferActionsModal
        action={action}
        onClose={() => setAction(null)}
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

export default DispatchHistoryTable
