'use client'

import { useEffect, useMemo, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Accordion from '@mui/material/Accordion'
import AccordionSummary from '@mui/material/AccordionSummary'
import AccordionDetails from '@mui/material/AccordionDetails'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import TablePagination from '@mui/material/TablePagination'
import Skeleton from '@mui/material/Skeleton'
import Alert from '@mui/material/Alert'
import Snackbar from '@mui/material/Snackbar'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import tableStyles from '@core/styles/table.module.css'
import { useRequestReplenishment } from '@/hooks/useBranchTransfers'
import { useUserRole } from '@/hooks/useUserRole'
import { useVariantProducts } from '@/hooks/useVariants'
import { variantService } from '@/services/variantService'
import type { Variant, VariantSize } from '@/types/api/variants'
import { prendas } from '@/views/Dashboard/central-warehouse/units'
import StockStatusCell from '@/views/Dashboard/central-warehouse/StockStatusCell'
import SubtractBranchStockModal from './SubtractBranchStockModal'
import type { SubtractTarget } from './SubtractBranchStockModal'

type SizeRow = {
  variantSizeId: number
  sizeName: string
  availableStock: number
  warehouseStock: number

  // Del deposito, lo apartado que NO se puede pasar al piso: pedidos con QR sin
  // pagar y, desde el 31/10, tambien las ventas web en curso. El calculo de lo
  // movible no cambia (warehouseStock - heldInWarehouse), solo lo que incluye
  heldInWarehouse: number
  inTransitStock: number
  centralWarehouseStock: number
  pendingReplenishmentRequest: boolean
}

type ColorGroup = {
  key: string
  colorName: string
  colorCode: string
  sizes: SizeRow[]
}

type ProductGroup = {
  key: string
  productName: string
  onFloor: number
  colors: ColorGroup[]
}

// El back devuelve una variante por producto-color: para el acordeon se reagrupa por producto
const groupByProduct = (variants: Variant[]): ProductGroup[] => {
  const groups = new Map<string, ProductGroup>()

  variants.forEach((variant, index) => {
    const productName = variant.product?.name || 'Producto'
    const productKey = String(variant.product?.id ?? variant.productId ?? productName)

    const sizes: SizeRow[] = (variant.variants || []).map((size: VariantSize) => ({
      variantSizeId: Number(size.id),
      sizeName: typeof size.size === 'object' ? size.size.name : String(size.size ?? ''),
      availableStock: size.availableStock || 0,
      warehouseStock: size.warehouseStock || 0,
      heldInWarehouse: size.heldInWarehouse || 0,
      inTransitStock: size.inTransitStock || 0,
      centralWarehouseStock: size.centralWarehouseStock || 0,
      pendingReplenishmentRequest: !!size.pendingReplenishmentRequest
    }))

    const color: ColorGroup = {
      key: `${productKey}-${variant.id ?? index}`,
      colorName: variant.color?.name || variant.colorName || 'Color',
      colorCode: variant.color?.code || variant.colorCode || '#000',
      sizes
    }

    const existing = groups.get(productKey)
    const onFloor = sizes.reduce((sum, size) => sum + size.availableStock, 0)

    if (existing) {
      existing.colors.push(color)
      existing.onFloor += onFloor
    } else {
      groups.set(productKey, { key: productKey, productName, onFloor, colors: [color] })
    }
  })

  return [...groups.values()]
}

// Lo que realmente se puede pasar al piso: el deposito menos lo apartado por
// pedidos con QR sin pagar. Sin esto el campo deja escribir de mas y el back
// responde "Stock insuficiente en bodega... (apartada para el pedido #N)".
const movibleDesdeBodega = (size: SizeRow) => size.warehouseStock - size.heldInWarehouse

const BranchStockTable = () => {
  const queryClient = useQueryClient()

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [toFloor, setToFloor] = useState<Record<number, number>>({})
  const [toWarehouse, setToWarehouse] = useState<Record<number, number>>({})
  const [subtractTarget, setSubtractTarget] = useState<SubtractTarget | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  // Dar de baja es solo ADMIN/SUPERVISOR: encargado y cajero no la tienen
  const { isAdminLike } = useUserRole()

  // Atajo: solo suma la talla al aviso abierto. Verlo, quitar o anular es en
  // Avisos de reposicion.
  //
  // Se confirma antes: el boton esta en la misma fila que los campos de mover
  // stock, y un clic de mas le manda un pedido a la central sin que nadie lo
  // haya decidido. Ademas conviene decir que pasa despues, que no es obvio
  const requestReplenishment = useRequestReplenishment()
  const [aAvisar, setAAvisar] = useState<{ variantSizeId: number; label: string } | null>(null)

  const handleRequestReplenishment = async () => {
    if (!aAvisar) return

    try {
      await requestReplenishment.mutateAsync({ variantIds: [aAvisar.variantSizeId] })
      setSnackbar({
        message: 'Agregada a su aviso. Puede revisarlo en el menú Avisos de reposición.',
        severity: 'success'
      })
      setAAvisar(null)
    } catch (error: any) {
      setSnackbar({ message: error?.response?.data?.message || 'No se pudo avisar a la central', severity: 'error' })
    }
  }

  // Sin branchId: el back resuelve la sucursal del usuario
  const { data, isLoading, isError, isPlaceholderData } = useVariantProducts(page, pageSize, search, undefined, true, true)

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 500)

    return () => clearTimeout(timer)
  }, [searchInput])

  const groups = useMemo(() => groupByProduct(data?.data || []), [data])

  const stockById = useMemo(() => {
    const map: Record<number, SizeRow> = {}

    groups.forEach(group =>
      group.colors.forEach(color =>
        color.sizes.forEach(size => {
          map[size.variantSizeId] = size
        })
      )
    )

    return map
  }, [groups])

  const toFloorEntries = Object.entries(toFloor).filter(([, quantity]) => quantity > 0)
  const toWarehouseEntries = Object.entries(toWarehouse).filter(([, quantity]) => quantity > 0)
  const hasChanges = toFloorEntries.length > 0 || toWarehouseEntries.length > 0

  const toFloorUnits = toFloorEntries.reduce((sum, [, quantity]) => sum + quantity, 0)
  const toWarehouseUnits = toWarehouseEntries.reduce((sum, [, quantity]) => sum + quantity, 0)

  const overStock =
    toFloorEntries.some(
      ([id, qty]) =>
        qty > (stockById[Number(id)]?.warehouseStock ?? 0) - (stockById[Number(id)]?.heldInWarehouse ?? 0)
    ) ||
    toWarehouseEntries.some(([id, qty]) => qty > (stockById[Number(id)]?.availableStock ?? 0))

  const total = data?.meta?.total || 0

  const setQuantity = (setter: typeof setToFloor, variantSizeId: number, value: string) => {
    const quantity = parseInt(value, 10)

    setter(prev => {
      const next = { ...prev }

      if (!quantity || quantity <= 0) delete next[variantSizeId]
      else next[variantSizeId] = quantity

      return next
    })
  }

  const pendingInProduct = (group: ProductGroup) =>
    group.colors.reduce(
      (sum, color) =>
        sum +
        color.sizes.reduce(
          (acc, size) => acc + (toFloor[size.variantSizeId] || 0) + (toWarehouse[size.variantSizeId] || 0),
          0
        ),
      0
    )

  const handleSave = async () => {
    setIsSaving(true)

    const moves = [
      ...toFloorEntries.map(([id, quantity]) => ({
        variantId: Number(id),
        quantity,
        direction: 'warehouse_to_floor' as const
      })),
      ...toWarehouseEntries.map(([id, quantity]) => ({
        variantId: Number(id),
        quantity,
        direction: 'floor_to_warehouse' as const
      }))
    ]

    const failedToFloor: Record<number, number> = {}
    const failedToWarehouse: Record<number, number> = {}
    let movedUnits = 0

    for (const move of moves) {
      try {
        await variantService.transferStock(move)
        movedUnits += move.quantity
      } catch {
        if (move.direction === 'warehouse_to_floor') failedToFloor[move.variantId] = move.quantity
        else failedToWarehouse[move.variantId] = move.quantity
      }
    }

    // Lo que fallo queda en el input para reintentar
    setToFloor(failedToFloor)
    setToWarehouse(failedToWarehouse)
    queryClient.invalidateQueries({ queryKey: ['variants'] })
    setIsSaving(false)

    const failedCount = Object.keys(failedToFloor).length + Object.keys(failedToWarehouse).length

    setSnackbar(
      failedCount === 0
        ? { message: `Se movieron ${prendas(movedUnits)}`, severity: 'success' }
        : { message: `Se movieron ${prendas(movedUnits)}; ${failedCount} no se pudieron mover`, severity: 'error' }
    )
  }

  return (
    <>
      <Card>
        <CardHeader
          title='Stock'
          subheader='Lo recibido ingresa a la bodega. Para venderlo, debe pasarse a la tienda.'
        />

        <Box className='flex flex-wrap items-center justify-between gap-4 px-6 pb-4'>
          <CustomTextField
            placeholder='Buscar producto...'
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            className='max-sm:is-full sm:is-[300px]'
          />

          <Box className='flex flex-wrap items-center gap-3 max-sm:is-full'>
            {toFloorUnits > 0 && (
              <Chip label={`${toFloorUnits} a tienda`} color='success' variant='tonal' size='small' />
            )}
            {toWarehouseUnits > 0 && (
              <Chip label={`${toWarehouseUnits} a bodega`} color='secondary' variant='tonal' size='small' />
            )}
            {hasChanges && (
              <Button
                color='secondary'
                onClick={() => {
                  setToFloor({})
                  setToWarehouse({})
                }}
                disabled={isSaving}
              >
                Descartar
              </Button>
            )}
            <Button
              variant='contained'
              onClick={handleSave}
              disabled={!hasChanges || overStock || isSaving}
              startIcon={isSaving ? <CircularProgress size={16} /> : <i className='tabler-device-floppy' />}
            >
              {isSaving ? 'Guardando...' : 'Guardar cambios'}
            </Button>
          </Box>
        </Box>

        {overStock && (
          <Box sx={{ px: 6, pb: 4 }}>
            <Alert severity='error'>Hay cantidades que superan el stock disponible.</Alert>
          </Box>
        )}

        <Divider />

        {isError ? (
          <Box sx={{ p: 4 }}>
            <Alert severity='error'>Error al cargar el stock.</Alert>
          </Box>
        ) : isLoading ? (
          <Box sx={{ p: 6 }}>
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} height={48} sx={{ mb: 1 }} />
            ))}
          </Box>
        ) : groups.length === 0 ? (
          <Box sx={{ p: 8, textAlign: 'center' }}>
            <Typography color='text.secondary'>
              {search ? 'No se encontraron productos' : 'La sucursal todavía no tiene stock'}
            </Typography>
          </Box>
        ) : (
          <Box sx={{ opacity: isPlaceholderData ? 0.6 : 1, transition: 'opacity 0.2s' }}>
            {groups.map(group => {
              const groupPending = pendingInProduct(group)
              const isOpen = expanded[group.key] ?? groupPending > 0

              return (
                <Accordion
                  key={group.key}
                  disableGutters

                  // Las filas cerradas no se montan: con muchos productos eran cientos de inputs invisibles.
                  // Las cantidades viven en toFloor/toWarehouse, no en los inputs, asi que no se pierden.
                  slotProps={{ transition: { unmountOnExit: true } }}
                  expanded={isOpen}
                  onChange={(_, open) => setExpanded(prev => ({ ...prev, [group.key]: open }))}
                  sx={{
                    borderInlineStart: '3px solid',
                    borderInlineStartColor: isOpen ? 'primary.main' : 'transparent'
                  }}
                >
                  <AccordionSummary
                    expandIcon={<i className='tabler-chevron-down' />}
                    sx={{ bgcolor: isOpen ? 'primary.lighterOpacity' : 'transparent' }}
                  >
                    <Box className='flex flex-wrap items-center gap-3'>
                      <Typography className='font-medium' color={isOpen ? 'primary.main' : 'text.primary'}>
                        {group.productName}
                      </Typography>
                      <Chip
                        label={`${group.onFloor} en tienda`}
                        size='small'
                        variant='tonal'
                        color={group.onFloor > 0 ? 'success' : 'default'}
                      />
                      <Typography variant='body2' color='text.secondary'>
                        {group.colors.length} color(es)
                      </Typography>
                      {groupPending > 0 && (
                        <Chip label={`${groupPending} sin guardar`} size='small' variant='tonal' color='warning' />
                      )}
                    </Box>
                  </AccordionSummary>

                  <AccordionDetails sx={{ p: 0 }}>
                    <div className='overflow-x-auto'>
                      <table className={tableStyles.table}>
                        <thead>
                          <tr>
                            <th>Color</th>
                            <th>Talla</th>
                            <th>Bodega</th>
                            <th>Pasar a tienda</th>
                            <th>Tienda</th>
                            <th>Devolver a bodega de sucursal</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {group.colors.flatMap(color =>
                            color.sizes.map((size, sizeIndex) => {
                              const label = `${group.productName} · ${color.colorName} · Talla ${size.sizeName}`

                              return (
                                <tr key={size.variantSizeId}>
                                  <td>
                                    {/* El color se escribe una sola vez por bloque de tallas */}
                                    {sizeIndex === 0 && (
                                      <Box className='flex items-center gap-2'>
                                        <Box
                                          sx={{
                                            width: 16,
                                            height: 16,
                                            borderRadius: '50%',
                                            bgcolor: color.colorCode,
                                            border: '1px solid',
                                            borderColor: 'divider'
                                          }}
                                        />
                                        <Typography variant='body2'>{color.colorName}</Typography>
                                      </Box>
                                    )}
                                  </td>
                                  <td>
                                    <Typography variant='body2'>{size.sizeName}</Typography>
                                  </td>
                                  <td>
                                    <StockStatusCell stock={size.warehouseStock} />
                                    {/* Lo apartado sigue en el deposito pero no se puede mover */}
                                    {size.heldInWarehouse > 0 && (
                                      <Typography variant='caption' color='text.secondary' display='block'>
                                        {size.heldInWarehouse} apartadas
                                      </Typography>
                                    )}
                                  </td>
                                  <td>
                                    <Tooltip
                                      title={
                                        movibleDesdeBodega(size) === 0
                                          ? size.heldInWarehouse > 0
                                            ? 'Todo lo de bodega está apartado para un pedido'
                                            : 'Sin stock en la bodega'
                                          : `Hasta ${movibleDesdeBodega(size)}`
                                      }
                                    >
                                      <span>
                                        <CustomTextField
                                          type='number'
                                          size='small'
                                          placeholder='0'
                                          disabled={movibleDesdeBodega(size) === 0}
                                          error={(toFloor[size.variantSizeId] || 0) > movibleDesdeBodega(size)}
                                          value={toFloor[size.variantSizeId] || ''}
                                          onChange={e => setQuantity(setToFloor, size.variantSizeId, e.target.value)}
                                          sx={{ width: '100px' }}
                                          inputProps={{ min: 0, max: movibleDesdeBodega(size) }}
                                        />
                                      </span>
                                    </Tooltip>
                                  </td>
                                  <td>
                                    <StockStatusCell stock={size.availableStock} />
                                  </td>
                                  <td>
                                    <Tooltip
                                      title={
                                        size.availableStock === 0
                                          ? 'Sin stock en la tienda'
                                          : `Hasta ${size.availableStock}`
                                      }
                                    >
                                      <span>
                                        <CustomTextField
                                          type='number'
                                          size='small'
                                          placeholder='0'
                                          disabled={size.availableStock === 0}
                                          error={(toWarehouse[size.variantSizeId] || 0) > size.availableStock}
                                          value={toWarehouse[size.variantSizeId] || ''}
                                          onChange={e =>
                                            setQuantity(setToWarehouse, size.variantSizeId, e.target.value)
                                          }
                                          sx={{ width: '100px' }}
                                          inputProps={{ min: 0, max: size.availableStock }}
                                        />
                                      </span>
                                    </Tooltip>
                                  </td>
                                  <td>
                                    <Box className='flex items-center'>
                                      <Tooltip
                                        title={
                                          size.pendingReplenishmentRequest
                                            ? 'Reposición pedida: la central todavía no la atiende'
                                            : 'Avisar a la central que falta'
                                        }
                                      >
                                        <span>
                                          <IconButton
                                            size='small'
                                            color='primary'
                                            disabled={size.pendingReplenishmentRequest}
                                            onClick={() => setAAvisar({ variantSizeId: size.variantSizeId, label })}
                                          >
                                            <i
                                              className={
                                                size.pendingReplenishmentRequest
                                                  ? 'tabler-clipboard-check'
                                                  : 'tabler-clipboard-plus'
                                              }
                                            />
                                          </IconButton>
                                        </span>
                                      </Tooltip>
                                      {isAdminLike && (
                                        <Tooltip title='Dar de baja'>
                                          <span>
                                            <IconButton
                                              size='small'
                                              color='error'
                                              disabled={size.availableStock === 0 && size.warehouseStock === 0}
                                              onClick={() =>
                                                setSubtractTarget({
                                                  variantSizeId: size.variantSizeId,
                                                  label,
                                                  availableStock: size.availableStock,
                                                  warehouseStock: size.warehouseStock
                                                })
                                              }
                                            >
                                              <i className='tabler-trash' />
                                            </IconButton>
                                          </span>
                                        </Tooltip>
                                      )}
                                    </Box>
                                  </td>
                                </tr>
                              )
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </AccordionDetails>
                </Accordion>
              )
            })}
          </Box>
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

      {/* Avisar manda un pedido a la central: se confirma antes, y se dice
          que pasa despues (la central decide cuanto manda, no sale solo) */}
      <Dialog open={!!aAvisar} onClose={() => setAAvisar(null)} maxWidth='xs' fullWidth>
        <DialogTitle>
          <Typography fontWeight='bold'>¿Avisar a la central que falta?</Typography>
        </DialogTitle>

        <DialogContent>
          <Typography>
            <strong>{aAvisar?.label}</strong>
          </Typography>

          <Alert severity='info' sx={{ mt: 3 }}>
            Se agrega a su <strong>aviso de reposición</strong>. No se pide una cantidad: la central decide cuánto
            mandarle. Puede sacarla o anular el aviso desde el menú <strong>Avisos de reposición</strong> mientras no
            lo atiendan.
          </Alert>
        </DialogContent>

        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button
            onClick={() => setAAvisar(null)}
            disabled={requestReplenishment.isPending}
            variant='outlined'
            fullWidth
          >
            No, volver
          </Button>
          <Button
            onClick={handleRequestReplenishment}
            variant='contained'
            disabled={requestReplenishment.isPending}
            startIcon={
              requestReplenishment.isPending ? <CircularProgress size={16} color='inherit' /> : <i className='tabler-clipboard-plus' />
            }
            fullWidth
          >
            {requestReplenishment.isPending ? 'Avisando...' : 'Sí, avisar'}
          </Button>
        </DialogActions>
      </Dialog>

      <SubtractBranchStockModal
        target={subtractTarget}
        onClose={() => setSubtractTarget(null)}
        showMessage={(message, severity) => setSnackbar({ message, severity })}
      />

      <Snackbar
        open={!!snackbar}
        autoHideDuration={4000}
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

export default BranchStockTable
