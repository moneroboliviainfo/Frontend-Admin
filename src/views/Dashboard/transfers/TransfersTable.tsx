'use client'

// Una sola pantalla para TODOS los traslados y todos los roles (doc 15 §6).
//
// Antes lo mismo estaba repartido en cuatro pantallas (Bodega Central →
// Reposiciones, Reposiciones, Pedidos entre sucursales, Inventario →
// Reposiciones de la central) y había que saber de antemano en cuál mirar.
// Acá entran los tres tipos juntos: `GET /branch-transfers` sin `type` los
// devuelve todos, y cada fila ya viene con su `stage`, su `stageLabel` y sus
// `allowedActions` calculados por el back para quien está mirando. Por eso la
// pantalla es la misma para el cajero y para el admin.
//
// Los filtros responden DOS preguntas distintas y por eso están separados
// (doc 15 §6, 27/11/2026): "qué tengo que hacer" son los chips de arriba, con
// su contador; "qué clase de traslado es" es el desplegable Tipo. Mezclarlos
// en una sola fila de chips saturaba la pantalla. El resto (estado, dirección,
// fechas) casi no hace falta y vive plegado en "Más filtros".
//
// Qué distingue cada fila:
//   branch_request + forCustomer    -> pedido de un cliente
//   branch_request sin forCustomer  -> pedido para la sucursal
//   replenishment  + fromRequest    -> reposición que pidió la sucursal (aviso)
//   replenishment  sin fromRequest  -> reposición que decidió la central
//   central_return                  -> devolución a la central

import { useState } from 'react'

import { useRouter } from 'next/navigation'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Collapse from '@mui/material/Collapse'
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
import { useBranchTransfers, usePendingCount, useTransferCount } from '@/hooks/useBranchTransfers'
import { useCentralWarehouseAlerts } from '@/hooks/useCentralWarehouseAlerts'
import { useUserRole } from '@/hooks/useUserRole'
import type { BranchTransfer, BranchTransferListParams, PendingCount } from '@/types/api/branchTransfer'
import StageChip, { PendingReviewChip } from '@/views/Dashboard/central-warehouse/StageChip'
import TransferPrintMenu from '@/views/Dashboard/central-warehouse/TransferPrintMenu'
import TransfersHelpDialog from './TransfersHelpDialog'
import TransferDetailsModal from '@/views/Dashboard/central-warehouse/TransferDetailsModal'
import TransferActionsModal from '@/views/Dashboard/central-warehouse/TransferActionsModal'
import ReceiveTransferModal from '@/views/Dashboard/receptions/ReceiveTransferModal'
import DispatchRequestModal from '@/views/Dashboard/receptions/DispatchRequestModal'
import RefundRequestModal from '@/views/Dashboard/receptions/RefundRequestModal'
import NotPickedUpModal from '@/views/Dashboard/receptions/NotPickedUpModal'
import RequestQrDialog from '@/views/Dashboard/sales/instore/components/RequestQrDialog'
import AttendReplenishmentModal from '@/views/Dashboard/replenishments/AttendReplenishmentModal'
import { canDo, hasPendingReview, isRestockRequest, transferUnits } from '@/views/Dashboard/central-warehouse/transfers'
import { distintas, prendas } from '@/views/Dashboard/central-warehouse/units'

type ActionKind = 'cancel' | 'mark-lost' | 'review'

// Un chip "Por hacer": su contador y su consulta cuentan lo mismo, para que el
// número y la lista no se contradigan (doc 15 §6)
type PorHacer = {
  id: string
  label: string
  badge?: keyof PendingCount
  params: BranchTransferListParams
}

const TODOS: PorHacer = { id: 'all', label: 'Todos', params: {} }

// Lo que espera una acción de la sucursal.
//
// "Esperando pago" es el rato en que un pedido de cliente se cobra por QR y el
// banco todavía no confirmó: con efectivo o tarjeta ni existe. Dura minutos,
// pero un QR vencido NO anula el pedido: queda esperando a que la sucursal
// genere otro o lo anule, y sin el chip habría que ir a buscarlo
const DE_LA_TIENDA: PorHacer[] = [
  // Primero lo que tiene a alguien esperando del otro lado y plata trabada:
  // un pedido sin despachar deja a un cliente de otra sucursal esperando Y la
  // prenda inmovilizada fuera del stock
  {
    id: 'to-dispatch',
    label: 'Enviar',
    badge: 'toDispatch',
    params: { status: 'pending_dispatch', direction: 'outgoing' }
  },

  // Lo que llegó y no se recibió no figura en el stock de nadie: no se puede
  // vender hasta que alguien lo cuente
  {
    id: 'to-receive',
    label: 'Recibir',
    badge: 'toReceive',
    params: { status: 'in_transit', direction: 'incoming' }
  },

  // Hay un cliente que ya pagó y tiene fecha límite, pero el reloj corre en
  // días, no en horas
  { id: 'pickup', label: 'Entregar al cliente', badge: 'awaitingPickup', params: { awaitingPickup: true } },

  // Plata del cliente, pero se resuelve cuando la persona aparece
  { id: 'refund', label: 'Devolver dinero', badge: 'pendingRefunds', params: { pendingRefund: true } },

  // Último: dura minutos y casi siempre se resuelve solo. Solo pide una
  // decisión cuando el QR vence (ahí no se anula el pedido: hay que generar
  // otro o anularlo)
  { id: 'payment', label: 'Esperando pago', badge: 'awaitingPayment', params: { status: 'pending_payment' } }
]

// Lo que espera una acción de la central
const DE_LA_CENTRAL: PorHacer[] = [
  // Primero: hay sucursales sin mercadería esperando que alguien decida
  {
    id: 'requests',
    label: 'Atender avisos',
    badge: 'replenishmentRequestsPending',
    params: { type: 'replenishment', fromRequest: true, status: 'pending_dispatch' }
  },

  // Después: prendas que no están en ningún lado y nadie explicó
  { id: 'review', label: 'Revisar faltantes', badge: 'pendingReview', params: { discrepancyStatus: 'pending_review' } },

  // Último: la mercadería viaja hacia la bodega, nadie la espera con urgencia
  {
    id: 'returns',
    label: 'Recibir devoluciones',
    badge: 'returnsToReceive',
    params: { type: 'central_return', status: 'in_transit' }
  }
]

// Ya no hay "envío de la central": todo lo que manda la bodega es una
// reposición, y un aviso es una reposición que todavía está esperando
const TIPOS: { value: string; label: string; params: BranchTransferListParams }[] = [
  { value: 'all', label: 'Todos', params: {} },
  { value: 'customer', label: 'Pedido de cliente', params: { type: 'branch_request', forCustomer: true } },
  { value: 'branch', label: 'Pedido para la sucursal', params: { type: 'branch_request', forCustomer: false } },
  { value: 'replenishment', label: 'Reposición', params: { type: 'replenishment' } },
  { value: 'return', label: 'Devolución', params: { type: 'central_return' } }
]

// 'pending_payment' esta aca pero NO como chip: es el rato en que un pedido de
// cliente se cobra por QR y el banco no confirmo. Dura minutos y con efectivo
// o tarjeta ni existe, asi que no merece un acceso rapido; se busca cuando
// hace falta
const ESTADOS: [NonNullable<BranchTransferListParams['status']>, string][] = [
  ['pending_payment', 'Esperando el pago del cliente'],
  ['pending_dispatch', 'Pendiente de envío'],
  ['in_transit', 'En camino'],
  ['received', 'Ya llegó'],
  ['not_found', 'No se pudo enviar'],
  ['lost', 'Se perdió en el camino'],
  ['cancelled', 'Anulado']
]

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString('es-BO') : '—')

// Un chip con su número.
//
// El número sale de `pending-count`, que es una sola consulta para todos. Pero
// ese endpoint responde "lo que espera a la central" y no sabe de la sucursal
// del selector: con una elegida, la lista se filtra y el contador no, y el
// número dejaría de coincidir con las filas.
//
// Por eso, cuando hay sucursal elegida, el número se cuenta con la MISMA
// consulta de la lista (`useTransferCount` pide una página de 1 y se queda con
// el total). Así el chip nunca miente, con sucursal o sin ella.
const ChipPorHacer = ({
  opcion,
  activo,
  disabled,
  branchId,
  fallback,
  onClick
}: {
  opcion: PorHacer
  activo: boolean
  disabled: boolean
  branchId?: number
  fallback: number | null
  onClick: () => void
}) => {
  const propio = useTransferCount({ ...opcion.params, branchId }, !!branchId && !!opcion.badge)

  const count = opcion.badge ? (branchId ? propio : fallback) : null

  return (
    <Chip
      clickable
      disabled={disabled}
      color={activo ? 'primary' : 'default'}
      variant={activo ? 'filled' : 'outlined'}
      onClick={onClick}
      label={
        <Box className='flex items-center gap-2'>
          <span>{opcion.label}</span>
          {count !== null && (
            <Box
              component='span'
              sx={{
                minWidth: 18,
                height: 18,
                px: 0.5,
                borderRadius: '9px',
                fontSize: '0.7rem',
                lineHeight: '18px',
                textAlign: 'center',
                bgcolor: activo ? 'rgba(255,255,255,0.25)' : 'action.selected'
              }}
            >
              {count}
            </Box>
          )}
        </Box>
      }
    />
  )
}

const formatDay = (value: string | null) => (value ? new Date(value).toLocaleDateString('es-BO') : '')

const money = (value: string | null) => `Bs ${Number(value ?? 0).toFixed(2)}`

// La línea chica bajo el tipo: cambia según la clase de fila, porque lo que
// hace falta saber de un pedido cobrado (cuánto pagó, hasta cuándo retira) no
// es lo mismo que de un aviso (qué escribió la sucursal). Sin esto habría que
// abrir cada fila para saber de qué se trata
const detalleDe = (transfer: BranchTransfer): string[] => {
  const lineas: string[] = []

  if (transfer.customerName) lineas.push(transfer.customerName)

  // Lo que ya pagó el cliente al encargar
  if (transfer.advanceAmount && Number(transfer.advanceAmount) > 0) {
    lineas.push(`Pagó ${money(transfer.advanceAmount)}`)
  }

  // Lo que hay que devolverle: es el número que el cajero necesita a la vista
  if (transfer.refundPending && Number(transfer.refundPending) > 0) {
    lineas.push(`A devolver ${money(transfer.refundPending)}`)
  }

  // Solo mientras lo espera: pasado el plazo ya lo dice la etapa
  if (transfer.pickupDeadline && transfer.stage === 'awaiting_customer') {
    lineas.push(`Retira hasta ${formatDay(transfer.pickupDeadline)}`)
  }

  // La nota de quien lo pidió, que es lo que explica un aviso
  if (transfer.note) lineas.push(`“${transfer.note}”`)

  return lineas
}

// Qué es cada fila: es lo que reemplaza a "saber en qué pantalla estoy", así
// que va en un chip de color sólido y no en texto chico. El color es lo que se
// reconoce de un vistazo cuando hay veinte filas mezcladas
type Clase = { label: string; color: 'primary' | 'secondary' | 'error' | 'warning' | 'info' | 'success' }

const tipoDe = (transfer: BranchTransfer): Clase => {
  if (transfer.type === 'central_return') return { label: 'Devolución', color: 'error' }

  // Desde el 27/11/2026 todo lo que manda la central es una reposición; si
  // todavía es un aviso sin atender, se dice así
  if (transfer.type === 'replenishment') {
    return transfer.fromRequest && transfer.status === 'pending_dispatch'
      ? { label: 'Aviso de reposición', color: 'warning' }
      : { label: 'Reposición', color: 'primary' }
  }

  return isRestockRequest(transfer)
    ? { label: 'Pedido para la sucursal', color: 'success' }
    : { label: 'Pedido de cliente', color: 'info' }
}

const TransfersTable = () => {
  const router = useRouter()
  const { isAdminLike } = useUserRole()
  const { selectedBranch, selectedBranchId } = useBranchContext()

  const porHacer = [TODOS, ...(isAdminLike ? DE_LA_CENTRAL : DE_LA_TIENDA)]

  const [chip, setChip] = useState('all')
  const [tipo, setTipo] = useState('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [search, setSearch] = useState('')
  const [ayuda, setAyuda] = useState(false)

  // Plegados: con los chips casi no hacen falta (doc 15 §6)
  const [masFiltros, setMasFiltros] = useState(false)
  const [status, setStatus] = useState<'all' | NonNullable<BranchTransferListParams['status']>>('all')
  const [direction, setDirection] = useState<'all' | 'incoming' | 'outgoing'>('all')
  const [rango, setRango] = useState<DateRange>(emptyRange)

  const [details, setDetails] = useState<BranchTransfer | null>(null)
  const [toReceive, setToReceive] = useState<BranchTransfer | null>(null)
  const [toDispatch, setToDispatch] = useState<BranchTransfer | null>(null)
  const [toRefund, setToRefund] = useState<BranchTransfer | null>(null)
  const [toNotPickedUp, setToNotPickedUp] = useState<BranchTransfer | null>(null)
  const [toAttend, setToAttend] = useState<number | null>(null)
  const [qrTransferId, setQrTransferId] = useState<number | null>(null)
  const [action, setAction] = useState<{ kind: ActionKind; transfer: BranchTransfer } | null>(null)
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  const chipActual = porHacer.find(v => v.id === chip) || TODOS
  const tipoActual = TIPOS.find(t => t.value === tipo) || TIPOS[0]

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
          ...chipActual.params,

          // El tipo va después del chip: si los dos traen `type`, manda el
          // desplegable, que es lo que el usuario acaba de elegir
          ...tipoActual.params,
          ...(branchId ? { branchId } : {}),
          ...(status !== 'all' ? { status } : {}),
          ...(direction !== 'all' && puedeFiltrarDireccion ? { direction } : {}),
          ...rangeParams(rango)
        }
  )

  // Los contadores NO se piden con la sucursal del selector.
  //
  // `GET /pending-count` responde distinto segun con que se pregunte: con una
  // sucursal contesta "lo que espera a esa sucursal", y ahi `returnsToReceive`
  // es siempre 0 (una tienda no recibe devoluciones) y
  // `replenishmentRequestsPending` significa otra cosa (doc 15 §3). Por eso el
  // chip de "Recibir devoluciones" marcaba 0 con 4 filas en la lista.
  //
  // Los de la central salen del hook que ya hace las dos consultas bien; los de
  // la sucursal, de pending-count sin sucursal (el back resuelve la suya)
  const deLaCentral = useCentralWarehouseAlerts()
  const { data: deLaSucursal } = usePendingCount(undefined, !isAdminLike)

  // Sin sucursal elegida alcanza con pending-count, que es una sola consulta
  const contador = (badge: keyof PendingCount): number => {
    if (!isAdminLike) return deLaSucursal?.[badge] ?? 0

    if (badge === 'pendingReview') return deLaCentral.pendingReview
    if (badge === 'replenishmentRequestsPending') return deLaCentral.replenishmentRequestsPending
    if (badge === 'returnsToReceive') return deLaCentral.returnsToReceive

    return 0
  }

  const transfers = data?.data || []
  const total = data?.meta?.total || 0

  const hayMasFiltros = status !== 'all' || direction !== 'all' || hasRange(rango)

  const abrirAccion = (kind: ActionKind, transfer: BranchTransfer) => {
    setDetails(null)
    setAction({ kind, transfer })
  }

  // Lo que todavía vive en su pantalla: en vez de repetir el formulario acá (y
  // tener dos versiones que se van separando), se lleva al lugar que lo
  // resuelve
  const irA = (ruta: string) => router.push(ruta)

  // Un solo botón destacado por fila; el resto quedan como íconos. Sale de
  // `allowedActions`, nunca de reglas nuestras
  const accionPrincipal = (transfer: BranchTransfer) => {
    if (canDo(transfer, 'receive', false)) {
      return { label: 'Recibir', icon: 'tabler-package-import', run: () => setToReceive(transfer) }
    }

    if (canDo(transfer, 'attend', false)) {
      return { label: 'Atender', icon: 'tabler-truck-delivery', run: () => setToAttend(transfer.id) }
    }

    if (canDo(transfer, 'review', false)) {
      return { label: 'Revisar', icon: 'tabler-checkup-list', run: () => abrirAccion('review', transfer) }
    }

    if (canDo(transfer, 'dispatch', false)) {
      return { label: 'Despachar', icon: 'tabler-send', run: () => setToDispatch(transfer) }
    }

    if (canDo(transfer, 'generateQr', false)) {
      return { label: 'Generar QR', icon: 'tabler-qrcode', run: () => setQrTransferId(transfer.id) }
    }

    if (canDo(transfer, 'pickupInPos', false)) {
      return { label: 'Retirar en POS', icon: 'tabler-shopping-cart', run: () => irA('/sales/instore') }
    }

    if (canDo(transfer, 'refund', false)) {
      return { label: 'Devolver', icon: 'tabler-cash', run: () => setToRefund(transfer) }
    }

    return null
  }

  return (
    <>
      <Card>
        <CardHeader
          title='Envíos y pedidos'
          subheader={
            isAdminLike
              ? 'Mercadería entre la bodega y las sucursales. Las ventas por la web están en Ventas.'
              : 'Mercadería entre la bodega y su sucursal. Las ventas por la web están en Ventas.'
          }
          action={
            <Box className='flex flex-wrap items-center gap-2'>
              {/* Late hasta que alguien lo abre: la pantalla junta mucho y la
                  ayuda es lo que evita que se use mal */}
              <Tooltip title='¿Qué muestra cada cosa?'>
                <IconButton
                  size='small'
                  onClick={() => setAyuda(true)}
                  sx={{
                    bgcolor: 'primary.main',

                    // El icono es una fuente: sin forzarlo acá se queda con el
                    // color que el tema le pone a los IconButton
                    color: 'common.white',
                    '& i': { color: 'common.white' },
                    '&:hover': { bgcolor: 'primary.dark' },

                    // Un halo corto que late: se ve sin tapar lo de al lado
                    animation: 'ayudaLatido 1.6s ease-in-out infinite',
                    '@keyframes ayudaLatido': {
                      '0%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(var(--mui-palette-primary-mainChannel) / 0.6)' },
                      '70%': { transform: 'scale(1.1)', boxShadow: '0 0 0 5px rgba(var(--mui-palette-primary-mainChannel) / 0)' },
                      '100%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(var(--mui-palette-primary-mainChannel) / 0)' }
                    }
                  }}
                >
                  <i className='tabler-help' />
                </IconButton>
              </Tooltip>

              <Chip
                label={isAdminLike ? 'Vista de la central' : 'Vista de la sucursal'}
                size='small'
                variant='tonal'
                color='info'
              />
              {isAdminLike && (
                <Button
                  variant='contained'
                  size='small'
                  startIcon={<i className='tabler-plus' />}
                  onClick={() => irA('/central-warehouse')}
                >
                  Nueva reposición
                </Button>
              )}
            </Box>
          }
        />

        {/* 1. Qué tengo que hacer. Cada rol ve solo los suyos, con el contador
            de pending-count: el número y la lista cuentan lo mismo */}
        <Box sx={{ px: 6, pb: 3 }}>
          <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 1 }}>
            PRINCIPAL
          </Typography>

          <Box className='flex flex-wrap items-center gap-2'>
            {porHacer.map(opcion => (
              <ChipPorHacer
                key={opcion.id}
                opcion={opcion}
                activo={chip === opcion.id}
                disabled={!!search}
                branchId={branchId}
                fallback={opcion.badge ? contador(opcion.badge) : null}
                onClick={() => {
                  setChip(opcion.id)
                  setPage(1)
                }}
              />
            ))}
          </Box>
        </Box>

        {/* 2. Qué clase de traslado es, más el número (que siempre se ve) */}
        <Box className='flex flex-wrap items-end gap-4' sx={{ px: 6, pb: 3 }}>
          <TransferSearchField
            value={search}
            onChange={valor => {
              setSearch(valor)
              setPage(1)
            }}
          />

          <CustomTextField
            select
            label='¿Qué es?'
            value={tipo}
            disabled={!!search}
            onChange={e => {
              setTipo(e.target.value)
              setPage(1)
            }}
            className='max-sm:is-full sm:is-[210px]'
          >
            {TIPOS.map(opcion => (
              <MenuItem key={opcion.value} value={opcion.value}>
                {opcion.label}
              </MenuItem>
            ))}
          </CustomTextField>

          <Button
            variant={hayMasFiltros ? 'tonal' : 'outlined'}
            disabled={!!search}
            onClick={() => setMasFiltros(abierto => !abierto)}
            endIcon={<i className={masFiltros ? 'tabler-chevron-up' : 'tabler-chevron-down'} />}
          >
            Más filtros
          </Button>

          {isAdminLike && (
            <Typography variant='caption' color='text.secondary' sx={{ ml: 'auto' }}>
              {branchId
                ? `Sucursal: ${selectedBranch?.name || 'la elegida'}`
                : 'Sucursal: todas (elija una arriba para filtrar)'}
            </Typography>
          )}
        </Box>

        {/* 3. Lo que casi nunca hace falta */}
        <Collapse in={masFiltros && !search}>
          <Box className='flex flex-wrap items-center gap-4' sx={{ px: 6, pb: 4 }}>
            <CustomTextField
              select
              label='Estado'
              value={status}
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

            {puedeFiltrarDireccion && (
              <CustomTextField
                select
                label='Dirección'
                value={direction}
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
            />

            {hayMasFiltros && (
              <Button
                size='small'
                color='secondary'
                onClick={() => {
                  setStatus('all')
                  setDirection('all')
                  setRango(emptyRange)
                  setPage(1)
                }}
              >
                Quitar
              </Button>
            )}
          </Box>
        </Collapse>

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
                ? `No se encontró el #${search}`
                : chip !== 'all'
                  ? `No hay nada en “${chipActual.label}”`
                  : hasRange(rango)
                    ? 'No hay nada en ese rango de fechas'
                    : 'No hay nada con esos filtros'}
            </Typography>
          </Box>
        ) : (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>N°</th>
                  <th>¿Qué es?</th>
                  <th>Desde → Hasta</th>
                  <th>Estado</th>
                  <th>Fecha</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map(transfer => {
                  const pendingReview = hasPendingReview(transfer)
                  const principal = accionPrincipal(transfer)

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
                          {prendas(transferUnits(transfer))} · {distintas(transfer.items.length)}
                        </Typography>
                      </td>

                      <td>
                        <Chip
                          label={tipoDe(transfer).label}
                          color={tipoDe(transfer).color}
                          size='medium'
                          sx={{ fontWeight: 500, mb: 1 }}
                        />
                        {detalleDe(transfer).map(linea => (
                          <Typography key={linea} variant='caption' color='text.secondary' display='block'>
                            {linea}
                          </Typography>
                        ))}
                      </td>

                      <td>
                        <Typography variant='body2'>
                          {transfer.sourceBranch?.name || 'Bodega Central'} → {transfer.destinationBranch?.name || '—'}
                        </Typography>
                      </td>

                      {/* La etapa, no el estado: "En camino" no dice si hay
                          algo que hacer, "Por recibir" sí (doc 15 §6) */}
                      <td>
                        <Box className='flex flex-wrap items-center gap-2'>
                          <StageChip transfer={transfer} />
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
                          <Button
                            size='small'
                            variant='outlined'
                            color='secondary'
                            onClick={() => setDetails(transfer)}
                          >
                            Detalle
                          </Button>

                          {/* Remito, comprobante de recepción y etiquetas:
                              cada uno aparece solo cuando corresponde */}
                          <TransferPrintMenu transfer={transfer} />

                          {principal && (
                            <Button
                              size='small'
                              variant='contained'
                              startIcon={<i className={principal.icon} />}
                              onClick={principal.run}
                            >
                              {principal.label}
                            </Button>
                          )}

                          {canDo(transfer, 'cancel', false) && (
                            <Button size='small' color='error' onClick={() => abrirAccion('cancel', transfer)}>
                              Anular
                            </Button>
                          )}

                          {canDo(transfer, 'markLost', false) && (
                            <Tooltip title='Marcar perdido: no está en ningún lado'>
                              <IconButton size='small' color='error' onClick={() => abrirAccion('mark-lost', transfer)}>
                                <i className='tabler-alert-triangle' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {canDo(transfer, 'markNotPickedUp', false) && (
                            <Tooltip title='El cliente no lo retiró'>
                              <IconButton size='small' color='secondary' onClick={() => setToNotPickedUp(transfer)}>
                                <i className='tabler-user-x' />
                              </IconButton>
                            </Tooltip>
                          )}

                          {canDo(transfer, 'addVariants', false) && (
                            <Tooltip title='Agregar o quitar variantes del aviso'>
                              <IconButton size='small' onClick={() => irA('/replenishments')}>
                                <i className='tabler-pencil' />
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

      <TransfersHelpDialog open={ayuda} onClose={() => setAyuda(false)} isAdminLike={isAdminLike} />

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

      <DispatchRequestModal
        transfer={toDispatch}
        onClose={() => setToDispatch(null)}
        showMessage={(message, severity) => setSnackbar({ message, severity })}
      />

      <RefundRequestModal
        transfer={toRefund}
        onClose={() => setToRefund(null)}
        showMessage={(message, severity) => setSnackbar({ message, severity })}
      />

      <NotPickedUpModal
        transfer={toNotPickedUp}
        onClose={() => setToNotPickedUp(null)}
        showMessage={(message, severity) => setSnackbar({ message, severity })}
      />

      <RequestQrDialog
        transferId={qrTransferId}
        onClose={() => setQrTransferId(null)}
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
