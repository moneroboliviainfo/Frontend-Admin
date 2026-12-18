import React, { useState } from 'react'

import {
  Grid,
  Card,
  CardContent,
  Typography,
  TextField,
  Box,
  Chip,
  Badge,
  InputAdornment,
  CircularProgress,
  TablePagination,
  Stepper,
  Step,
  StepLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Alert
} from '@mui/material'

import { toast } from 'react-toastify'

import { useTransferStock } from '@/hooks/useVariants'
import RequestFromBranchModal from './RequestFromBranchModal'
import RequestQrDialog from './RequestQrDialog'
import type { RequestTarget } from './RequestFromBranchModal'
import { useBranchContext } from '@/contexts/BranchContext'
import { useUserRole } from '@/hooks/useUserRole'
import { aplicaEnSucursal } from '@/utils/discountScope'

// Un pedido recibido en esta tienda que espera a su cliente
export type PickupOrder = {
  id: number
  customerName: string | null
  customerPhone: string | null
  customerCi: string | null
  pickupDeadline: string | null
  paid: boolean
}

const formatDay = (value: string | null) => (value ? new Date(value).toLocaleDateString('es-BO') : '—')

interface ProductCatalogProps {
  searchTerm: string
  onSearchChange: (value: string) => void

  // Enter en el buscador: el lector lo manda al terminar de leer un QR
  onSearchSubmit?: (value: string) => void
  cartItemsCount: number
  activeStepIndex: number
  steps: string[]
  isLoading: boolean
  variants: any[]
  variantsPage: number
  variantsLimit: number
  totalVariants: number
  onPageChange: (event: unknown, newPage: number) => void
  onProductClick: (item: any) => void
  pickupByVariant?: Record<number, PickupOrder[]>
  linkedTransferId?: number | null
  onToggleLink?: (transferId: number) => void
}

const ProductCatalog: React.FC<ProductCatalogProps> = ({
  searchTerm,
  onSearchChange,
  onSearchSubmit,
  cartItemsCount,
  activeStepIndex,
  steps,
  isLoading,
  variants,
  variantsPage,
  variantsLimit,
  totalVariants,
  onPageChange,
  onProductClick,
  pickupByVariant = {},
  linkedTransferId = null,
  onToggleLink
}) => {
  const [transferTarget, setTransferTarget] = useState<any | null>(null)
  const [requestTarget, setRequestTarget] = useState<RequestTarget | null>(null)
  const [qrTransferId, setQrTransferId] = useState<number | null>(null)

  // Varios pedidos de la misma talla: el cajero elige el del cliente que tiene enfrente
  const [pickupChoices, setPickupChoices] = useState<PickupOrder[] | null>(null)
  const [transferQty, setTransferQty] = useState<string>('')
  const [transferError, setTransferError] = useState<string | null>(null)
  const transferStock = useTransferStock()

  // Solo aplica si algún día un ADMIN entra al POS; MANAGER/CASHIER se resuelven solos
  const { selectedBranchId, isAdmin } = useBranchContext()
  const branchId = isAdmin ? (selectedBranchId ?? undefined) : undefined

  // Para decidir si un descuento se muestra hace falta saber en QUE sucursal se
  // esta vendiendo. El cajero y el encargado la traen fija del login; el admin,
  // del selector. No se puede usar `branchId` de arriba: ese va undefined para
  // M/C porque el back resuelve su sucursal solo
  const { userBranch } = useUserRole()
  const sucursalDeLaVenta = isAdmin ? selectedBranchId : userBranch?.id

  const handleOpenTransfer = (e: React.MouseEvent, item: any) => {
    e.stopPropagation()
    setTransferTarget(item)
    setTransferQty('')
  }

  const handleCloseTransfer = () => {
    setTransferTarget(null)
    setTransferQty('')
    setTransferError(null)
  }

  // Lo que se puede traer: el deposito menos lo apartado por pedidos con QR
  const transferMax = transferTarget?.movableWarehouseStock ?? 0
  const transferQuantity = parseInt(transferQty, 10) || 0

  // Antes se recortaba en silencio al maximo y se mandaba igual: ahora se avisa y no deja confirmar
  const transferOverMax = transferQuantity > transferMax
  const canTransfer = transferQuantity > 0 && !transferOverMax

  const handleConfirmTransfer = async () => {
    if (!transferTarget || !canTransfer) return

    setTransferError(null)

    try {
      await transferStock.mutateAsync({
        variantId: transferTarget.variantSizeId,
        quantity: transferQuantity,
        direction: 'warehouse_to_floor',
        branchId
      })
      handleCloseTransfer()
    } catch (error: any) {
      // El error queda en el modal: los toast no tienen contenedor montado y no se ven
      setTransferError(error?.response?.data?.message || 'No se pudo traer el stock a la tienda')
    }
  }

  const formatCurrency = (amount: number | string) => {
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount

    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(numAmount)
  }

  return (
    <>
      <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ p: 3, borderBottom: 1, borderColor: 'divider' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Typography variant='h6'>Catálogo de Productos</Typography>
            <Badge badgeContent={cartItemsCount} color='primary'>
              <span style={{ fontSize: '1.2em' }}>🛒</span>
            </Badge>
          </Box>
          {cartItemsCount > 0 && (
            <Box sx={{ flex: 1, maxWidth: '400px', ml: 0 }}>
              <Stepper
                activeStep={activeStepIndex}
                sx={{
                  p: 0,
                  justifyContent: 'flex-start',
                  '& .MuiStep-root': { paddingLeft: 0 },
                  '& .MuiStepLabel-label': { textAlign: 'left', marginLeft: 0 }
                }}
              >
                {steps.map((label, index) => (
                  <Step key={index}>
                    <StepLabel>{label}</StepLabel>
                  </Step>
                ))}
              </Stepper>
            </Box>
          )}
        </Box>
        <TextField
          fullWidth
          placeholder='Buscar producto...'
          value={searchTerm}
          onChange={e => onSearchChange(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') onSearchSubmit?.((e.target as HTMLInputElement).value)
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position='start'>
                <span>🔍</span>
              </InputAdornment>
            )
          }}
        />
      </Box>
      <CardContent sx={{ flex: 1, overflow: 'auto', p: 3 }}>
        {isLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
            <CircularProgress />
          </Box>
        ) : variants.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 8, color: 'text.secondary' }}>
            <Typography sx={{ fontSize: '3rem', mb: 2, opacity: 0.5 }}>🔍</Typography>
            <Typography variant='h6'>No se encontraron productos</Typography>
          </Box>
        ) : (
          <Grid container spacing={2}>
            {variants.map(item => (
              <Grid item xs={6} sm={4} md={3} lg={2.4} key={`${item.variantSizeId}-${item.colorVariant.id}`}>
                <Card
                  sx={{
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    height: '100%',
                    opacity: isLoading ? 0.6 : 1,
                    pointerEvents: isLoading ? 'none' : 'auto',
                    '&:hover': {
                      transform: 'translateY(-4px)',
                      boxShadow: 4
                    }
                  }}
                  onClick={() => onProductClick(item)}
                >
                  <CardContent sx={{ textAlign: 'center', p: 2 }}>
                    <Box
                      component='img'
                      src={item.multimedia?.[0] || 'https://via.placeholder.com/150'}
                      alt={item.displayName}
                      sx={{
                        width: 60,
                        height: 60,
                        objectFit: 'cover',
                        borderRadius: 1,
                        mb: 1,
                        mx: 'auto',
                        display: 'block'
                      }}
                    />
                    <Typography variant='body2' fontWeight='bold' sx={{ mb: 1, minHeight: '2.4em' }}>
                      {item.displayName}
                    </Typography>
                    <Chip label={`ID: ${item.variantSizeId}`} size='small' sx={{ mb: 1 }} />
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mb: 1 }}>
                      <Box
                        sx={{
                          width: 16,
                          height: 16,
                          borderRadius: '50%',
                          bgcolor: item.color?.code || '#ccc',
                          border: 1,
                          borderColor: 'divider'
                        }}
                      />
                      <Typography variant='caption' color='text.secondary'>
                        {item.color?.name}
                      </Typography>
                    </Box>
                    <Typography variant='caption' color='text.secondary' display='block' sx={{ mb: 1 }}>
                      Talla: {item.size}
                    </Typography>
                    {/* Solo si el descuento vale en ESTA sucursal: `appliesInStore`
                        dice "en alguna sucursal" y mostraba rebajas ajenas */}
                    {aplicaEnSucursal(item.product?.discount, sucursalDeLaVenta) ? (
                      <Box sx={{ mb: 1 }}>
                        <Typography
                          variant='caption'
                          color='text.secondary'
                          sx={{ textDecoration: 'line-through', display: 'block' }}
                        >
                          {item.price ? formatCurrency(item.price) : '-'}
                        </Typography>
                        <Chip
                          label={`-${item.product.discount.value}%`}
                          size='small'
                          color='error'
                          sx={{ mb: 0.5 }}
                        />
                        <Typography variant='h6' color='success.main' fontWeight='bold'>
                          {item.price
                            ? formatCurrency(parseFloat(item.price) * (1 - item.product.discount.value / 100))
                            : '-'}
                        </Typography>
                      </Box>
                    ) : (
                      <Typography variant='h6' color='primary' fontWeight='bold' sx={{ mb: 1 }}>
                        {item.price ? formatCurrency(item.price) : '-'}
                      </Typography>
                    )}
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
                      <Chip
                        label={`Stock: ${item.stock}`}
                        size='small'
                        color={item.stock > 10 ? 'success' : item.stock > 0 ? 'warning' : 'error'}
                      />
                      {item.warehouseStock > 0 && (
                        <>
                          <Typography
                            variant='caption'
                            color='text.secondary'
                            sx={{ fontSize: '0.68rem', lineHeight: 1.2 }}
                          >
                            Depósito: {item.movableWarehouseStock} disp.
                            {item.heldInWarehouse > 0 && ` (${item.heldInWarehouse} apartada)`}
                          </Typography>
                          <Button
                            size='small'
                            variant='outlined'
                            color='info'
                            disabled={item.movableWarehouseStock === 0}
                            onClick={e => handleOpenTransfer(e, item)}
                            startIcon={<i className='tabler-transfer' style={{ fontSize: '12px' }} />}
                            sx={{ fontSize: '0.68rem', lineHeight: 1.2, py: 0.25, px: 1, minWidth: 0 }}
                          >
                            Traer a tienda
                          </Button>
                        </>
                      )}
                      {(() => {
                        const orders = pickupByVariant[item.variantSizeId] || []

                        if (orders.length === 0) return null

                        const linked = orders.find(order => order.id === linkedTransferId)

                        // Con uno solo se enlaza de un clic, como siempre. Con varios se elige
                        // en el dialogo: enlazar el pedido de otro cliente le marcaria a el el retiro
                        const shown = linked || (orders.length === 1 ? orders[0] : null)

                        return (
                          <>
                            <Typography
                              variant='caption'
                              color='warning.main'
                              sx={{ fontSize: '0.68rem', lineHeight: 1.2, textAlign: 'center' }}
                            >
                              {shown
                                ? `Pedido #${shown.id}${shown.customerName ? ` · ${shown.customerName}` : ''}`
                                : `${orders.length} pedidos esperando`}
                            </Typography>
                            <Button
                              size='small'
                              variant={linked ? 'contained' : 'outlined'}
                              color={linked ? 'success' : 'warning'}
                              onClick={e => {
                                e.stopPropagation()

                                // Activar abre el dialogo con los datos del cliente: entregarle
                                // a la persona equivocada es lo unico que no se puede deshacer.
                                // Quitar el enlace si va de un clic, que es deshacer.
                                if (linked && orders.length === 1) onToggleLink?.(orders[0].id)
                                else setPickupChoices(orders)
                              }}
                              startIcon={
                                <i
                                  className={linked ? 'tabler-check' : orders.length > 1 ? 'tabler-users' : 'tabler-link'}
                                  style={{ fontSize: '12px' }}
                                />
                              }
                              sx={{ fontSize: '0.68rem', lineHeight: 1.2, py: 0.25, px: 1, minWidth: 0 }}
                            >
                              {linked ? 'Entrega este pedido' : orders.length > 1 ? 'Elegir pedido' : 'Entregar este pedido'}
                            </Button>
                          </>
                        )
                      })()}
                      {item.stock === 0 && item.warehouseStock === 0 && !pickupByVariant[item.variantSizeId]?.length && (
                        <Button
                          size='small'
                          variant='outlined'
                          color='warning'
                          onClick={e => {
                            e.stopPropagation()
                            setRequestTarget({
                              variantSizeId: item.variantSizeId,
                              label: `${item.displayName} · ${item.color?.name || ''} · Talla ${item.size}`
                            })
                          }}
                          startIcon={<i className='tabler-building-store' style={{ fontSize: '12px' }} />}
                          sx={{ fontSize: '0.68rem', lineHeight: 1.2, py: 0.25, px: 1, minWidth: 0 }}
                        >
                          Pedir a otra sucursal
                        </Button>
                      )}
                    </Box>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
      </CardContent>
      {variants.length > 0 && (
        <TablePagination
          component='div'
          count={totalVariants}
          page={variantsPage - 1}
          onPageChange={onPageChange}
          rowsPerPage={variantsLimit}
          rowsPerPageOptions={[]}
          labelRowsPerPage=''
          labelDisplayedRows={({ page, count }) => {
            const lastPage = Math.ceil(count / variantsLimit)

            return `Página ${page + 1} de ${lastPage} - Mostrando ${variants.length} productos (${count} variantes de color)`
          }}
        />
      )}
      </Card>

      <Dialog open={!!transferTarget} onClose={handleCloseTransfer} maxWidth='xs' fullWidth>
        <DialogTitle>Traer stock a tienda</DialogTitle>
        <DialogContent>
          <Typography variant='body2' color='text.secondary' sx={{ mb: 1 }}>
            {transferTarget?.displayName} · {transferTarget?.color?.name} · Talla {transferTarget?.size}
          </Typography>
          <Typography variant='body2' sx={{ mb: transferTarget?.heldInWarehouse > 0 ? 0.5 : 2 }}>
            Disponible en el depósito: <strong>{transferMax}</strong>
          </Typography>
          {transferTarget?.heldInWarehouse > 0 && (
            <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 2 }}>
              {transferTarget.heldInWarehouse} apartada(s) por pedidos con QR sin pagar: no se pueden traer.
            </Typography>
          )}
          <TextField
            fullWidth
            autoFocus
            type='number'
            size='small'
            label='Cantidad a traer'
            placeholder='0'
            value={transferQty}
            onChange={e => {
              setTransferQty(e.target.value)
              setTransferError(null)
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') handleConfirmTransfer()
            }}
            error={transferOverMax}
            helperText={
              transferOverMax
                ? `Solo hay ${transferMax} disponible(s) en el depósito`
                : `Máximo ${transferMax}`
            }
            inputProps={{ max: transferMax, min: 1 }}
          />
          {transferError && (
            <Alert severity='error' sx={{ mt: 3 }}>
              {transferError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseTransfer} color='secondary' disabled={transferStock.isPending}>
            Cancelar
          </Button>
          <Button
            onClick={handleConfirmTransfer}
            variant='contained'
            disabled={!canTransfer || transferStock.isPending}
            startIcon={transferStock.isPending ? <CircularProgress size={16} /> : <i className='tabler-check' />}
          >
            {transferStock.isPending ? 'Enviando...' : 'Confirmar'}
          </Button>
        </DialogActions>
      </Dialog>

      <RequestFromBranchModal
        target={requestTarget}
        onClose={() => setRequestTarget(null)}
        onAwaitingQr={transferId => {
          setRequestTarget(null)
          setQrTransferId(transferId)
        }}
        showMessage={(message, severity) => (severity === 'error' ? toast.error(message) : toast.success(message))}
      />

      <RequestQrDialog
        transferId={qrTransferId}
        onClose={() => setQrTransferId(null)}
        showMessage={(message, severity) => (severity === 'error' ? toast.error(message) : toast.success(message))}
      />

      {/* Cada pedido tiene su propia unidad apartada: se entrega el del cliente presente */}
      <Dialog open={!!pickupChoices} onClose={() => setPickupChoices(null)} maxWidth='xs' fullWidth>
        <DialogTitle>
          {pickupChoices && pickupChoices.length > 1 ? '¿De qué cliente es el pedido?' : 'Confirme a quién le entrega'}
          <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
            {pickupChoices && pickupChoices.length > 1
              ? 'Hay varios pedidos esperando esta prenda. Verifique el documento del cliente y elija el suyo.'
              : 'Verifique el documento del cliente contra estos datos antes de entregarle la prenda.'}
          </Typography>
        </DialogTitle>

        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {(pickupChoices || []).map(order => {
              const isLinked = order.id === linkedTransferId

              return (
                <Box
                  key={order.id}
                  sx={{
                    p: 3,
                    border: '1px solid',
                    borderColor: isLinked ? 'success.main' : 'divider',
                    borderRadius: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2
                  }}
                >
                  <Box>
                    <Typography variant='body2' className='font-medium'>
                      Pedido #{order.id} · {order.customerName || 'Sin nombre'}
                    </Typography>
                    <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                      {[order.customerCi && `CI ${order.customerCi}`, order.customerPhone].filter(Boolean).join(' · ') ||
                        'Sin datos de contacto'}
                    </Typography>
                    <Box className='flex flex-wrap items-center gap-1' sx={{ mt: 1 }}>
                      {order.paid && <Chip label='Pagado' size='small' variant='tonal' color='success' />}
                      <Typography variant='caption' color='text.secondary'>
                        Retira hasta {formatDay(order.pickupDeadline)}
                      </Typography>
                    </Box>
                  </Box>

                  <Button
                    size='small'
                    variant={isLinked ? 'outlined' : 'contained'}
                    color={isLinked ? 'secondary' : 'primary'}
                    onClick={() => {
                      // onToggleLink alterna: con otro enlazado lo reemplaza, con este lo quita
                      onToggleLink?.(order.id)
                      setPickupChoices(null)
                    }}
                  >
                    {isLinked ? 'Quitar' : 'Entregar este'}
                  </Button>
                </Box>
              )
            })}
          </Box>
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setPickupChoices(null)} color='secondary'>
            Cerrar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

export default ProductCatalog
