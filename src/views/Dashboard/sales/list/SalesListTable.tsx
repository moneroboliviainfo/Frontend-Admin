'use client'

import { useState, useEffect } from 'react'

import { useSearchParams, useRouter } from 'next/navigation'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Alert from '@mui/material/Alert'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'
import TablePagination from '@mui/material/TablePagination'
import CircularProgress from '@mui/material/CircularProgress'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Box from '@mui/material/Box'

import { useOrders } from '@/hooks/useSales'
import { useUserRole } from '@/hooks/useUserRole'
import { medioDePago, numeroDeVenta } from './components/orderFormatters'
import { esperaDesde, useOrdersAlerts } from '@/hooks/useOrdersAlerts'
import { useBranchContext } from '@/contexts/BranchContext'
import { cartService } from '@/services/salesService'
import OrderDetailsModal from './SaleDetailsModal'
import TableFilters from './TableFilters'
import type { Order } from '@/types/api/sales'

const getEstadoColor = (estado: string): 'primary' | 'error' | 'success' | 'warning' => {
  switch (estado) {
    case 'pending':
      return 'warning'
    case 'cancelled':
      return 'error'
    case 'paid':
    case 'completed':
      return 'success'
    case 'confirmed':
      return 'primary'
    case 'sent':
      return 'success'
    case 'expired':
      return 'error'
    case 'cancelled_for_edit':
      return 'warning'
    default:
      return 'primary'
  }
}

const getEstadoLabel = (estado: string): string => {
  const labels: Record<string, string> = {
    pending: 'Pendiente',
    cancelled: 'Cancelado',
    paid: 'Pagado',
    completed: 'Completado',
    confirmed: 'Confirmado',
    sent: 'Enviado',
    expired: 'Expirado',
    cancelled_for_edit: 'En Edición'
  }

  return labels[estado] || estado
}

const getRowBackgroundColor = (estado: string, edited?: boolean): string => {
  if (estado === 'cancelled' || estado === 'expired') {
    return 'bg-red-500/15 hover:bg-red-500/25'
  }

  if (edited) {
    return 'bg-amber-400/20 hover:bg-amber-400/30'
  }

  switch (estado) {
    case 'sent':
    case 'completed':
      return 'bg-green-500/10 hover:bg-green-500/20'
    case 'paid':
      return 'bg-yellow-500/10 hover:bg-yellow-500/20'
    case 'cancelled_for_edit':
      return 'bg-amber-400/15 hover:bg-amber-400/25'
    case 'pending':
      return 'bg-amber-500/10 hover:bg-amber-500/20'
    case 'confirmed':
      return 'bg-blue-500/10 hover:bg-blue-500/20'
    default:
      return 'hover:bg-actionHover'
  }
}

const getTipoLabel = (tipo: string): string => {
  return tipo === 'in_store' ? 'En Tienda' : 'En Línea'
}

const formatDate = (dateString: string): string => {
  const date = new Date(dateString)

  return date.toLocaleDateString('es-BO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const OrdersListTable = () => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { isCashier } = useUserRole()

  // Lo que espera despacho: el mismo numero del chip del menu
  const { toShip, fedexNeedsNewTracking, oldestPaidAt } = useOrdersAlerts()

  // Sucursal activa: solo el ADMIN la manda (MANAGER/CASHIER se resuelven solos en el backend)
  const { selectedBranchId, isAdmin, isReady } = useBranchContext()
  const branchId = isAdmin ? (selectedBranchId ?? undefined) : undefined

  const [page, setPage] = useState(0)
  const [limit, setLimit] = useState(10)
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  const [modalOpen, setModalOpen] = useState(false)

  // Todos los roles arrancan viendo las dos: en tienda y en linea
  const [typeFilter, setTypeFilter] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [paymentTypeFilter, setPaymentTypeFilter] = useState('all')
  const [isExporting, setIsExporting] = useState(false)

  // Atajo del aviso de "por despachar": no es un filtro mas de la fila de
  // arriba, se prende desde el cartel y se apaga con su X
  const [soloPorDespachar, setSoloPorDespachar] = useState(false)

  // Estados para búsqueda por billing
  const [searchOrderId, setSearchOrderId] = useState('')
  const [searchName, setSearchName] = useState('')
  const [searchCi, setSearchCi] = useState('')
  const [appliedSearch, setAppliedSearch] = useState<{ orderId?: string; name?: string; ci?: string }>({})

  const { data, isLoading, isError } = useOrders({
    page: page + 1,
    limit,
    type: typeFilter === 'all' ? undefined : (typeFilter as 'in_store' | 'online'),
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    paymentType: paymentTypeFilter === 'all' ? undefined : (paymentTypeFilter as 'cash' | 'card' | 'qr' | 'giftCard' | 'mixed'),

    // 'paid' en una venta en linea es cobrada y sin enviar
    ...(soloPorDespachar ? { type: 'online' as const, status: 'paid' as const } : {}),
    orderId: appliedSearch.orderId ? parseInt(appliedSearch.orderId, 10) : undefined,
    name: appliedSearch.name || undefined,
    ci: appliedSearch.ci || undefined,
    branchId
  }, isReady)

  // Detectar parámetro showOrderId para abrir modal automáticamente (después de editar una orden)
  useEffect(() => {
    const showOrderId = searchParams.get('showOrderId')

    if (showOrderId && data?.data) {
      const orderId = parseInt(showOrderId, 10)
      const orderToShow = data.data.find(order => order.id === orderId)

      if (orderToShow) {
        setSelectedOrder(orderToShow)
        setModalOpen(true)

        // Limpiar el parámetro de la URL sin recargar la página
        router.replace('/sales/list', { scroll: false })
      }
    }
  }, [searchParams, data?.data, router])

  const handleRowClick = (order: Order) => {
    setSelectedOrder(order)
    setModalOpen(true)
  }

  const handleCloseModal = () => {
    setModalOpen(false)
    setSelectedOrder(null)
  }

  const handleChangePage = (_: unknown, newPage: number) => {
    setPage(newPage)
  }

  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setLimit(parseInt(event.target.value, 10))
    setPage(0)
  }

  const handleExportToExcel = async () => {
    try {
      setIsExporting(true)

      const blob = await cartService.exportToExcel({
        type: typeFilter === 'all' ? undefined : (typeFilter as 'in_store' | 'online'),
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        paymentType: paymentTypeFilter === 'all' ? undefined : (paymentTypeFilter as 'cash' | 'card' | 'qr' | 'giftCard' | 'mixed'),
        branchId
      })

      // Crear un URL para el blob y descargar el archivo
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = `ventas_${new Date().toISOString().split('T')[0]}.xlsx`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
    } catch (error) {
      console.error('Error al exportar a Excel:', error)
      alert('Error al generar el reporte de Excel')
    } finally {
      setIsExporting(false)
    }
  }

  const handleSearch = () => {
    setAppliedSearch({
      orderId: searchOrderId || undefined,
      name: searchName || undefined,
      ci: searchCi || undefined
    })
    setPage(0)
  }

  const handleClearSearch = () => {
    setSearchOrderId('')
    setSearchName('')
    setSearchCi('')
    setAppliedSearch({})
    setPage(0)
  }

  const activeSearchField = searchOrderId ? 'orderId' : searchName ? 'name' : searchCi ? 'ci' : null
  const hasActiveSearch = appliedSearch.orderId || appliedSearch.name || appliedSearch.ci

  if (isLoading) {
    return (
      <Card className='flex justify-center items-center p-10'>
        <CircularProgress />
      </Card>
    )
  }

  if (isError) {
    return (
      <Card className='p-6'>
        <Typography color='error'>Error al cargar las órdenes</Typography>
      </Card>
    )
  }

  const orders = data?.data || []
  const meta = data?.meta

  return (
    <>
      <Card>
        <CardHeader
          title='Filtros y Acciones'
          className='pbe-4'
          action={
            !isCashier && (
              <Button variant='contained' color='primary' onClick={handleExportToExcel} disabled={isExporting}>
                {isExporting ? 'Generando...' : 'Generar Reporte Excel '}
              </Button>
            )
          }
        />

        {/* El aviso de lo que falta despachar, con el atajo para ver solo eso.
            Es la continuacion del chip del menu: ahi se ve el numero, aca se
            resuelve */}
        {toShip > 0 && (
          <Box sx={{ px: 6, pb: 4 }}>
            <Alert
              severity='warning'
              action={
                soloPorDespachar ? (
                  <Button color='inherit' size='small' onClick={() => setSoloPorDespachar(false)}>
                    Ver todas
                  </Button>
                ) : (
                  <Button
                    color='inherit'
                    size='small'
                    onClick={() => {
                      setSoloPorDespachar(true)
                      setPage(0)
                    }}
                  >
                    Ver solo esas
                  </Button>
                )
              }
            >
              {toShip === 1 ? '1 venta en línea pagada espera' : `${toShip} ventas en línea pagadas esperan`} despacho
              {oldestPaidAt ? ` (la más antigua, ${esperaDesde(oldestPaidAt)})` : ''}.
            </Alert>
          </Box>
        )}

        {/* La guia se cancelo: esas no salen hasta que alguien saque una nueva */}
        {fedexNeedsNewTracking > 0 && (
          <Box sx={{ px: 6, pb: 4 }}>
            <Alert severity='error'>
              {fedexNeedsNewTracking === 1
                ? '1 venta por FedEx tiene la guía cancelada'
                : `${fedexNeedsNewTracking} ventas por FedEx tienen la guía cancelada`}
              : hay que generar un código nuevo antes de despacharlas.
            </Alert>
          </Box>
        )}

        <TableFilters
          typeFilter={typeFilter}
          setTypeFilter={setTypeFilter}
          startDate={startDate}
          setStartDate={setStartDate}
          endDate={endDate}
          setEndDate={setEndDate}
          paymentTypeFilter={paymentTypeFilter}
          setPaymentTypeFilter={setPaymentTypeFilter}
        />

        <Box className='flex flex-wrap gap-3 p-6 pt-0 items-end'>
          <TextField
            size='small'
            label='Buscar por ID Orden'
            value={searchOrderId}
            onChange={e => setSearchOrderId(e.target.value.replace(/[^0-9]/g, ''))}
            disabled={!!activeSearchField && activeSearchField !== 'orderId'}
            className='w-[150px]'
          />
          <TextField
            size='small'
            label='Buscar por Nombre'
            value={searchName}
            onChange={e => setSearchName(e.target.value)}
            disabled={!!activeSearchField && activeSearchField !== 'name'}
            className='w-[180px]'
          />
          <TextField
            size='small'
            label='Buscar por CI'
            value={searchCi}
            onChange={e => setSearchCi(e.target.value)}
            disabled={!!activeSearchField && activeSearchField !== 'ci'}
            className='w-[150px]'
          />
          <Button
            variant='contained'
            size='small'
            onClick={handleSearch}
            disabled={!activeSearchField}
          >
            Buscar
          </Button>
          {hasActiveSearch && (
            <Button variant='outlined' size='small' color='secondary' onClick={handleClearSearch}>
              Limpiar
            </Button>
          )}
        </Box>

        <div className='overflow-x-auto'>
          <table className='w-full'>
            <thead>
              <tr className='border-b border-t'>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    ID
                  </Typography>
                </th>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    Estado
                  </Typography>
                </th>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    Tipo
                  </Typography>
                </th>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    Método de Pago
                  </Typography>
                </th>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    Fecha de Creación
                  </Typography>
                </th>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    Total
                  </Typography>
                </th>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    Items
                  </Typography>
                </th>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    Factura
                  </Typography>
                </th>
                <th className='text-left p-4'>
                  <Typography variant='body2' className='font-semibold'>
                    Cliente
                  </Typography>
                </th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={9} className='text-center p-8'>
                    <Typography color='text.secondary'>No hay órdenes disponibles</Typography>
                  </td>
                </tr>
              ) : (
                orders.map(order => (
                  <tr
                    key={order.id}
                    onClick={() => handleRowClick(order)}
                    className={`border-b cursor-pointer transition-colors ${getRowBackgroundColor(order.status, order.edited)}`}
                  >
                    <td className='p-4'>
                      <Typography variant='body2' className='font-medium'>
                        #{numeroDeVenta(order)}
                      </Typography>

                      {/* Una corrección guardada sin cobrar no es otra venta:
                          va acá, en la venta que corrige. Si nadie la cobra se
                          deshace sola y la venta queda como estaba */}
                      {order.pendingEdit && (
                        <Chip
                          label={`Corrección sin cobrar · Bs ${Number(order.pendingEdit.amountDue).toFixed(2)}`}
                          variant='tonal'
                          color='warning'
                          size='small'
                          sx={{ mt: 1 }}
                        />
                      )}
                    </td>
                    <td className='p-4'>
                      <Chip
                        label={getEstadoLabel(order.status)}
                        variant='tonal'
                        color={getEstadoColor(order.status)}
                        size='small'
                      />
                    </td>
                    <td className='p-4'>
                      <Box className='flex items-center gap-2'>
                        <Typography variant='body2'>{getTipoLabel(order.type)}</Typography>
                        {order.fedex_shipping_data && (
                          <Chip
                            label='FedEx'
                            variant='tonal'
                            color='info'
                            size='small'
                            icon={<i className='tabler-truck' style={{ fontSize: '14px' }} />}
                          />
                        )}
                      </Box>
                    </td>
                    <td className='p-4'>
                      <Typography variant='body2'>
                        {medioDePago(order)}
                      </Typography>
                    </td>
                    <td className='p-4'>
                      <Typography variant='body2' color='text.secondary'>
                        {order.createdAt ? formatDate(order.createdAt) : '-'}
                      </Typography>
                    </td>
                    <td className='p-4'>
                      <Typography variant='body2' className='font-semibold'>
                        Bs. {parseFloat(order.totalPrice).toFixed(2)}
                      </Typography>
                    </td>
                    <td className='p-4'>
                      <Typography variant='body2'>{order.items.length} productos</Typography>
                    </td>
                    <td className='p-4'>
                      {order.factura ? (
                        <Chip
                          label={
                            order.factura.estado === 'VALIDADA' ? 'Validada' :
                            order.factura.estado === 'PENDIENTE' ? 'Pendiente' :
                            order.factura.estado === 'REVERTIDA' ? 'Revertida' :
                            order.factura.estado
                          }
                          variant='tonal'
                          color={
                            order.factura.estado === 'VALIDADA' ? 'success' :
                            order.factura.estado === 'REVERTIDA' ? 'success' :
                            order.factura.estado === 'PENDIENTE' ? 'warning' :
                            'error'
                          }
                          size='small'
                        />
                      ) : (
                        <Typography variant='body2' color='text.secondary'>
                          -
                        </Typography>
                      )}

                      {/* La factura sigue valiendo, pero es de antes de la
                          corrección: solo se cambia si el cliente la pide */}
                      {order.facturaDesactualizada && (
                        <Typography variant='caption' color='warning.main' sx={{ display: 'block', mt: 0.5 }}>
                          De antes de la corrección
                        </Typography>
                      )}
                    </td>
                    <td className='p-4'>
                      <Typography variant='body2' color='text.secondary'>
                        {order.billing?.name || order.customer?.name || 'N/A'}
                      </Typography>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          component='div'
          count={meta?.total || 0}
          page={page}
          onPageChange={handleChangePage}
          rowsPerPage={limit}
          onRowsPerPageChange={handleChangeRowsPerPage}
          labelRowsPerPage='Filas por página:'
          labelDisplayedRows={({ from, to, count }) => `${from}-${to} de ${count}`}
        />
      </Card>

      <OrderDetailsModal open={modalOpen} onClose={handleCloseModal} order={selectedOrder} />
    </>
  )
}

export default OrdersListTable
