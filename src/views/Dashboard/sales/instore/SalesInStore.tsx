'use client'

import React, { useState, useMemo, useRef, useEffect } from 'react'

import { useRouter, useSearchParams } from 'next/navigation'

import {
  Grid,
  Box,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  CircularProgress,
  Typography,
  Divider
} from '@mui/material'

import { useQueryClient } from '@tanstack/react-query'

import {
  useAddToCart,
  useRepriceCart,
  useCancelEdit,
  useEditRepriceCart,
  useSetOrderPayment,
  useCreateOrder,
  useConfirmOrder,
  useCancelOrder,
  useGenerateQR,
  useVerifyPayment,
  useGetOrder,
  useUpdateOrder
} from '@/hooks/useSales'

import {
  useDailyCash,
  useOpenDailyCash,
  useCloseDailyCash,
  usePendingCountDailyCash,
  useCountDailyCash
} from '@/hooks/useDailyCash'
import type { DailyCash } from '@/types/api/dailyCash'
import { tieneDesglosePorMedio } from '@/utils/cashClosingReceipt'
import { useAwaitingPickupFor } from '@/hooks/useBranchTransfers'
import { isRestockRequest } from '@/views/Dashboard/central-warehouse/transfers'
import type { PickupOrder } from './components/ProductCatalog'
import type { ParteDePago } from './components/MixedPaymentPanel'
import { useUserRole } from '@/hooks/useUserRole'
import CloseCashSummaryModal from './CloseCashSummaryModal'
import CashExpensesPanel from './CashExpensesPanel'
import { useVariants } from '@/hooks/useVariants'
import type {
  CartItem,
  RepriceResponse,
  EditRepriceResponse,
  KeptPrice,
  Order,
  GenerateQRResponse,
  BillingInfo
} from '@/types/api/sales'
import type { Variant, VariantSize } from '@/types/api/variants'
import { useGiftCardLookup } from '@/hooks/useGiftCards'
import { GIFT_CARD_LINK, pareceEnlaceDeGiftCard } from '@/utils/giftCardLink'
import type { GiftCard } from '@/types/api/giftCards'
import ProductCatalog from './components/ProductCatalog'
import ShoppingCart from './components/ShoppingCart'
import PaymentDialog from './components/PaymentDialog'
import SuccessDialog from './components/SuccessDialog'
import CancelDialog from './components/CancelDialog'

interface CartItemLocal extends CartItem {
  variantInfo?: any
}

interface PaymentMethod {
  id: string
  name: string
  icon: string
  color: string
}

type SaleStep = 'BUILDING_CART' | 'VERIFYING_STOCK' | 'ORDER_CREATED' | 'PAYMENT' | 'COMPLETED' | 'CANCELLED'

const paymentMethods: PaymentMethod[] = [
  { id: 'cash', name: 'Efectivo', icon: '💵', color: '#4caf50' },
  { id: 'card', name: 'Tarjeta', icon: '💳', color: '#2196f3' },
  { id: 'qr', name: 'QR', icon: '📱', color: '#ff9800' }
]

const steps = ['Armando Carrito', 'Verificando Stock', 'Orden Creada', 'Procesando Pago']

const PointOfSale: React.FC = () => {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [dailyCashModalOpen, setDailyCashModalOpen] = useState(false)
  const [initialAmount, setInitialAmount] = useState('')
  const [dailyCashError, setDailyCashError] = useState('')

  const [closeDailyCashModalOpen, setCloseDailyCashModalOpen] = useState(false)
  const [gastosModalOpen, setGastosModalOpen] = useState(false)
  const [closingAmount, setClosingAmount] = useState('')
  const [closingNote, setClosingNote] = useState('')
  const [closeDailyCashError, setCloseDailyCashError] = useState('')

  // El back rechaza el cierre (409) si quedan ventas por cobrar o un QR de
  // anticipo vivo. Va aparte del error del campo: no es un monto mal escrito
  // sino algo que resolver antes, y el mensaje explica que falta
  const [closeBlockedReason, setCloseBlockedReason] = useState('')
  const [closedCash, setClosedCash] = useState<DailyCash | null>(null)

  const [searchTerm, setSearchTerm] = useState('')

  // La gift card que el cajero escaneó con el lector, lista para aplicarse al
  // cobrar. Se guarda lo LEÍDO tal cual (el enlace), que es lo que acepta el
  // pago: el `code` de la respuesta le llega enmascarado al personal
  const [giftCardEscaneada, setGiftCardEscaneada] = useState<{ texto: string; card: GiftCard } | null>(null)
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [cartItems, setCartItems] = useState<CartItemLocal[]>([])
  const [cartToken, setCartToken] = useState<string>('')
  const [currentStep, setCurrentStep] = useState<SaleStep>('BUILDING_CART')
  const [activeStepIndex, setActiveStepIndex] = useState(0)
  const [repriceData, setRepriceData] = useState<RepriceResponse | null>(null)
  const [orderData, setOrderData] = useState<Order | null>(null)
  const [selectedPayment, setSelectedPayment] = useState('')
  const [showPaymentDialog, setShowPaymentDialog] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [timeRemaining, setTimeRemaining] = useState<number>(0)
  const [orderExpiresAt, setOrderExpiresAt] = useState<Date | null>(null)
  const [showCancelDialog, setShowCancelDialog] = useState(false)
  const [showSuccessDialog, setShowSuccessDialog] = useState(false)
  const [variantsPage, setVariantsPage] = useState(1)
  const [variantsLimit] = useState(10)

  const [qrData, setQrData] = useState<GenerateQRResponse | null>(null)
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false)

  const [isEditingOrder, setIsEditingOrder] = useState(false)
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null)
  const [newOrderId, setNewOrderId] = useState<number | null>(null)

  const [billing, setBilling] = useState<BillingInfo>({
    ci: '',
    name: '',
    phone: '',
    email: '',
    complemento: '',
    codigoTipoDocumentoIdentidad: 1
  })

  const debounceTimerRef = useRef<NodeJS.Timeout>()
  const timerIntervalRef = useRef<NodeJS.Timeout>()
  const skipDebounceRef = useRef(false)

  const { data: dailyCashData, isLoading: isDailyCashLoading, error: dailyCashApiError } = useDailyCash()

  // El POS es de MANAGER/CASHIER: su sucursal viene del login
  const { userBranch, isCashier } = useUserRole()

  // Salida del modal de caja. El cajero no tiene acceso al dashboard: mandarlo
  // a /home lo dejaba atrapado sin poder abrir ninguna otra pantalla. Inventario
  // si lo puede usar sin caja abierta (recibir, pedir, ver stock).
  const salidaSinCaja = isCashier ? '/receptions' : '/home'

  // Despues de CERRAR la caja la salida es otra: el turno termino y lo natural
  // es ver lo que se vendio. No puede volver al POS —es la ruta donde ya esta,
  // asi que el push no lo desmontaria y el resumen volveria a aparecer— y
  // ademas el POS, al no encontrar caja, pediria abrir una nueva de inmediato.
  const salidaTrasCerrar = '/sales/list'

  // Un pedido por venta: enlazarlo marca el pedido entero como retirado
  const [linkedTransferId, setLinkedTransferId] = useState<number | null>(null)
  const queryClient = useQueryClient()
  const openDailyCash = useOpenDailyCash()
  const closeDailyCash = useCloseDailyCash()

  // Una caja que quedo abierta se cierra sola a las 00:00 y su dueño tiene que
  // contarla antes de abrir otra. Sin esto, "Abrir caja" responde 409 y el
  // cajero se queda sin poder vender, sin ninguna salida en pantalla.
  const { data: pendingCount, isLoading: isPendingCountLoading } = usePendingCountDailyCash()
  const countDailyCash = useCountDailyCash()
  const [countAmount, setCountAmount] = useState('')
  const [countNote, setCountNote] = useState('')
  const [countError, setCountError] = useState('')

  const addToCartMutation = useAddToCart()
  const repriceMutation = useRepriceCart()
  const editRepriceMutation = useEditRepriceCart()
  const setOrderPaymentMutation = useSetOrderPayment()
  const cancelEditMutation = useCancelEdit()

  // Lo que se conserva del precio original, por producto: alimenta el aviso
  // "precio original Bs X (quedan N u.)" de la pantalla de edicion
  const [keptPrices, setKeptPrices] = useState<KeptPrice[]>([])

  // Lo que la vista previa dice de la edición: cuánto hay que cobrar y si la
  // corrección quedó por debajo de lo ya pagado (el guardado la rechazaría)
  const [editInfo, setEditInfo] = useState<EditRepriceResponse | null>(null)

  // Después de guardar, cuando la corrección quedó más cara: la réplica está
  // pendiente y hay que cobrarle SOLO la diferencia. Mientras dura, el diálogo
  // de pago trabaja como en una venta común (la edición ya se guardó)
  const [cobrandoDiferencia, setCobrandoDiferencia] = useState(false)
  const [aCobrar, setACobrar] = useState<string | null>(null)

  // Entrando desde el listado de ventas a cobrar una corrección que quedó
  // guardada sin cobrar: acá no se edita nada, solo se cobra la diferencia
  const [cobrandoEdicionId, setCobrandoEdicionId] = useState<number | null>(null)

  // Lo que la recotizacion en vivo rechazo por stock: bloquea el "+" de esas
  // prendas y el boton de confirmar
  const [sinStock, setSinStock] = useState<number[]>([])
  const createOrderMutation = useCreateOrder()
  const confirmOrderMutation = useConfirmOrder()
  const cancelOrderMutation = useCancelOrder()
  const updateOrderMutation = useUpdateOrder()
  const generateQRMutation = useGenerateQR()
  const buscarGiftCard = useGiftCardLookup()

  const { data: paymentVerification } = useVerifyPayment(orderData?.id ? String(orderData.id) : '', isVerifyingPayment)
  const { data: editingOrderData, isLoading: isLoadingEditingOrder } = useGetOrder(editingOrderId, !!editingOrderId)
  const { data: edicionPendiente } = useGetOrder(cobrandoEdicionId, !!cobrandoEdicionId)
  const { data: variantsData, isLoading: isLoadingVariants } = useVariants(variantsPage, variantsLimit, debouncedSearch)

  // El modal de apertura espera a saber si hay conteo pendiente: con uno, lo
  // que corresponde es contar, no abrir (abrir daria 409)
  useEffect(() => {
    if (!isDailyCashLoading && !isPendingCountLoading && dailyCashApiError && !pendingCount && !closedCash) {
      setDailyCashModalOpen(true)
    }
  }, [isDailyCashLoading, isPendingCountLoading, dailyCashApiError, pendingCount, closedCash])

  useEffect(() => {
    const editOrderIdParam = searchParams.get('editOrderId')

    if (editOrderIdParam) {
      const orderId = parseInt(editOrderIdParam, 10)

      if (!isNaN(orderId)) {
        setEditingOrderId(orderId)
        setIsEditingOrder(true)
      }
    }

    // `cobrarEdicion` trae el id de la RÉPLICA (el `pendingEdit.id` del
    // listado), no el número de la venta: es la orden que se cobra
    const cobrarEdicionParam = searchParams.get('cobrarEdicion')

    if (cobrarEdicionParam) {
      const replicaId = parseInt(cobrarEdicionParam, 10)

      if (!isNaN(replicaId)) setCobrandoEdicionId(replicaId)
    }
  }, [searchParams])

  // Con la réplica en mano se entra directo al cobro, igual que si se acabara
  // de guardar la corrección. La diferencia la manda el back en `amountDue`:
  // calcularla acá se olvidaba del anticipo de un pedido
  useEffect(() => {
    if (!edicionPendiente || cobrandoDiferencia) return

    setOrderData(edicionPendiente)
    setACobrar(edicionPendiente.amountDue ?? edicionPendiente.totalPrice)

    // `expiresAt` es hasta cuando se puede cobrar: pasado eso la correccion se
    // deshace sola, asi que el cajero tiene que verlo correr
    if (edicionPendiente.expiresAt) setOrderExpiresAt(new Date(edicionPendiente.expiresAt))
    setCobrandoDiferencia(true)
    setSelectedPayment('')
    setCurrentStep('ORDER_CREATED')
    setActiveStepIndex(2)
    setShowPaymentDialog(true)
  }, [edicionPendiente, cobrandoDiferencia])

  useEffect(() => {
    if (editingOrderData && isEditingOrder && editingOrderData.items) {
      const loadedCartItems: CartItemLocal[] = editingOrderData.items
        .filter(item => item.variant && item.variant.id)
        .map(item => ({
          variantId: item.variant.id,
          quantity: item.quantity,
          variantInfo: {
            variantSizeId: item.variant.id,
            displayName: item.variant.productColor?.product?.name || 'Producto',
            color: item.variant.productColor?.color,
            size: typeof item.variant.size === 'string' ? item.variant.size : item.variant.size?.name,
            stock: 999,
            multimedia: item.variant.productColor?.multimedia || [],
            product: item.variant.productColor?.product,
            price: parseFloat(item.unit_price)
          }
        }))

      setCartItems(loadedCartItems)
      setErrorMessage('')
    }
  }, [editingOrderData, isEditingOrder])

  // Se valida acá lo mismo que valida el panel de cobro: avisar al escanear
  // es mucho mejor que descubrir al cobrar que la tarjeta no servía
  const escanearGiftCard = async (leido: string) => {
    try {
      setErrorMessage('')

      const encontrada = await buscarGiftCard.mutateAsync(leido)

      if (encontrada.status !== 'active' || encontrada.expired || Number(encontrada.available) <= 0) {
        setGiftCardEscaneada(null)
        setErrorMessage(
          encontrada.expired
            ? 'Esa gift card está vencida.'
            : encontrada.status === 'voided'
              ? 'Esa gift card está anulada.'
              : encontrada.status === 'pending_payment' && encontrada.paymentExpired
                ? 'Esa gift card venció sin pagarse: no vale nada.'
                : encontrada.status === 'pending_payment'
                  ? 'Esa gift card todavía no se pagó.'
                  : Number(encontrada.available) <= 0
                    ? 'Esa gift card no tiene saldo.'
                    : 'Esa gift card no se puede usar.'
        )

        return
      }

      setGiftCardEscaneada({ texto: leido, card: encontrada })
    } catch (error: any) {
      setGiftCardEscaneada(null)
      setErrorMessage(error?.response?.data?.message || 'No se encontró esa gift card')
    }
  }

  // Enter en el buscador (el lector lo manda al terminar de leer). Solo hace
  // algo si lo leido es el enlace de una gift card; las prendas se siguen
  // buscando solas mientras se escribe
  const procesarBusqueda = (texto: string) => {
    const leido = texto.trim()

    if (!GIFT_CARD_LINK.test(leido)) return

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }

    skipDebounceRef.current = true
    setSearchTerm('')
    escanearGiftCard(leido)
  }

  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }

    // El lector tambien lee el QR de una gift card, que lleva su ENLACE. Eso
    // no es una prenda: no hay que buscarlo en el catalogo sino preguntar por
    // la tarjeta y dejarla lista para el cobro. No se procesa tecla por tecla
    // (se mandaria el enlace a medias): se espera el Enter del lector
    // (`procesarBusqueda`). Por si el lector no manda Enter, se procesa igual
    // cuando deja de escribir un momento
    if (pareceEnlaceDeGiftCard(searchTerm)) {
      if (GIFT_CARD_LINK.test(searchTerm.trim())) {
        debounceTimerRef.current = setTimeout(() => procesarBusqueda(searchTerm), 400)
      }

      return () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current)
        }
      }
    }

    // Detectar formato QR: <qr>123</qr> y buscar inmediatamente
    const qrMatch = searchTerm.match(/<qr>\d+<\/qr>/)

    if (qrMatch) {
      setDebouncedSearch(searchTerm)
      setVariantsPage(1)
      skipDebounceRef.current = true

      setTimeout(() => {
        setSearchTerm('')
      }, 100)

      return
    }

    if (skipDebounceRef.current && searchTerm === '') {
      skipDebounceRef.current = false

      return
    }

    debounceTimerRef.current = setTimeout(() => {
      setDebouncedSearch(searchTerm)
      setVariantsPage(1)
    }, 500)

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
      }
    }
  }, [searchTerm])

  useEffect(() => {
    if (orderExpiresAt) {
      timerIntervalRef.current = setInterval(() => {
        const now = new Date().getTime()
        const expiration = orderExpiresAt.getTime()
        const remaining = Math.max(0, Math.floor((expiration - now) / 1000))

        setTimeRemaining(remaining)

        if (remaining === 0) {
          handleOrderExpired()
        }
      }, 1000)
    }

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current)
      }
    }
  }, [orderExpiresAt])

  useEffect(() => {
    const isPaid =
      paymentVerification === true ||
      (typeof paymentVerification === 'object' &&
        paymentVerification !== null &&
        'paid' in paymentVerification &&
        paymentVerification.paid === true)

    if (isPaid && isVerifyingPayment) {
      setIsVerifyingPayment(false)
      setCurrentStep('COMPLETED')
      setShowPaymentDialog(false)
      setShowSuccessDialog(true)

      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current)
      }
    }
  }, [paymentVerification, isVerifyingPayment])

  const allFlattenedVariants = useMemo(() => {
    if (!variantsData?.data) return []

    return variantsData.data
      .flatMap((variant: Variant) =>
        (variant.variants || []).map((size: VariantSize) => ({
          variantSizeId: size.id,
          colorVariant: variant,
          sizeVariant: size,
          displayName: variant.product?.name || 'Producto',
          color: variant.color,
          size: typeof size.size === 'string' ? size.size : size.size?.name,
          stock: size.availableStock || size.quantity || 0,
          warehouseStock: size.warehouseStock || 0,

          // Lo apartado por pedidos con QR sin pagar esta en el deposito pero no se
          // puede pasar a la tienda: lo que se puede traer es el resto
          heldInWarehouse: size.heldInWarehouse || 0,
          movableWarehouseStock: Math.max(0, (size.warehouseStock || 0) - (size.heldInWarehouse || 0)),
          inTransitStock: size.inTransitStock || 0,
          multimedia: variant.multimedia,
          product: variant.product,
          price: variant.product?.price
        }))
      )
      .filter(item => item.variantSizeId)
  }, [variantsData])

  const formatCurrency = (amount: number | string) => {
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount

    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(numAmount)
  }

  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60)
    const secs = seconds % 60

    return `${minutes}:${secs.toString().padStart(2, '0')}`
  }

  // Se consulta sobre las variantes visibles del catalogo para poder marcarlas ahi mismo
  const { data: awaitingPickupData } = useAwaitingPickupFor(
    allFlattenedVariants.map((variant: any) => variant.variantSizeId)
  )

  // variantId -> pedidos que lo esperan, para pintarlos en su tarjeta. Es una lista: dos
  // clientes pueden haber pedido la misma talla, y cada uno tiene su unidad apartada
  const pickupByVariant = useMemo(() => {
    const map: Record<number, PickupOrder[]> = {}

    // Lo pedido para la sucursal no tiene a quien entregarse: se vende como cualquier prenda
    ;(awaitingPickupData?.data || [])
      .filter(transfer => !isRestockRequest(transfer))
      .forEach(transfer => {
        transfer.items.forEach(item => {
          const orders = (map[item.variantId] ||= [])

          if (orders.some(order => order.id === transfer.id)) return

          orders.push({
            id: transfer.id,
            customerName: transfer.customerName,
            customerPhone: transfer.customerPhone,
            customerCi: transfer.customerCi,
            pickupDeadline: transfer.pickupDeadline,
            paid: !!transfer.advancePaidAt
          })
        })
      })

    return map
  }, [awaitingPickupData])

  const linkedTransfer = (awaitingPickupData?.data || []).find(transfer => transfer.id === linkedTransferId)

  // Solo un pedido ya pagado obliga a llevar sus prendas; uno sin cobro no
  const paidQuantities = useMemo(() => {
    const map: Record<number, number> = {}

    if (!linkedTransfer?.advancePaidAt) return map

    linkedTransfer.items.forEach(item => {
      map[item.variantId] = item.receivedQuantity ?? item.quantity ?? 0
    })

    return map
  }, [linkedTransfer])

  const getVariantInfo = (variantId: number) => {
    return allFlattenedVariants.find(v => v.variantSizeId === variantId)
  }

  // El catalogo esta paginado: una prenda del carrito puede no estar en la
  // pagina actual. El carrito guarda su info, asi que sirve de respaldo.
  const nombreDeVariante = (variantId: number) =>
    getVariantInfo(variantId)?.displayName ||
    cartItems.find(item => item.variantId === variantId)?.variantInfo?.displayName ||
    `Variante ${variantId}`

  // El back avisa el stock de dos formas: "Insufficient stock for variant 2436"
  // (venta normal) y "Insufficient stock for variants: [2436]" (edit-reprice).
  // El numero no le dice nada al cajero: se traduce a nombre de prenda.
  const variantesSinStock = (errorMsg: string): number[] => {
    if (!errorMsg.includes('Insufficient stock')) return []

    return (errorMsg.match(/\d+/g) || []).map(Number)
  }

  const mensajeDeStock = (ids: number[]) =>
    ids.length > 0
      ? `Sin stock suficiente: ${ids.map(nombreDeVariante).join(', ')}. Bajá la cantidad o quitá la prenda.`
      : 'Sin stock suficiente para una de las prendas del carrito.'

  const addToCart = (item: any) => {
    const existingItemIndex = cartItems.findIndex(cartItem => cartItem.variantId === item.variantSizeId)

    if (existingItemIndex >= 0) {
      const updatedCart = [...cartItems]

      updatedCart[existingItemIndex] = {
        ...updatedCart[existingItemIndex],
        quantity: updatedCart[existingItemIndex].quantity + 1
      }
      setCartItems(updatedCart)
    } else {
      setCartItems([
        ...cartItems,
        {
          variantId: item.variantSizeId!,
          quantity: 1,
          variantInfo: item
        }
      ])
    }
  }

  const updateQuantity = (variantId: number, newQuantity: number) => {
    // La venta de retiro tiene que llevar todas las prendas pagadas
    if (newQuantity < (paidQuantities[variantId] || 0)) return

    if (newQuantity <= 0) {
      removeFromCart(variantId)

      return
    }

    const updatedCart = cartItems.map(item =>
      item.variantId === variantId ? { ...item, quantity: newQuantity } : item
    )

    setCartItems(updatedCart)
  }

  const removeFromCart = (variantId: number) => {
    if (paidQuantities[variantId]) return

    setCartItems(cartItems.filter(item => item.variantId !== variantId))
  }

  // Al retirar un pedido, la factura suele ir a nombre de quien lo encargo:
  // se precarga, pero el cajero lo puede cambiar
  const prefillBillingFromTransfer = () => {
    if (!linkedTransfer || billing.ci.trim()) return

    setBilling(prev => ({
      ...prev,
      ci: linkedTransfer.customerCi || '',
      name: linkedTransfer.customerName || '',
      phone: linkedTransfer.customerPhone || ''
    }))
  }

  const clearCart = () => {
    setCartItems([])
    setCartToken('')
    setLinkedTransferId(null)
    setRepriceData(null)
    setOrderData(null)
    setCurrentStep('BUILDING_CART')
    setActiveStepIndex(0)
    setSelectedPayment('')
    setErrorMessage('')
    setTimeRemaining(0)
    setOrderExpiresAt(null)
    setQrData(null)
    setIsVerifyingPayment(false)
    setCobrandoDiferencia(false)
    setACobrar(null)

    // Si no, la gift card del cliente anterior sigue puesta en la venta
    // siguiente
    setGiftCardEscaneada(null)
    setBilling({
      ci: '',
      name: '',
      phone: '',
      email: '',
      complemento: '',
      codigoTipoDocumentoIdentidad: 1
    })

    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current)
    }
  }

  // Vista previa en vivo mientras se edita.
  //
  // El carrito pinta `repriceData` si lo tiene y si no el precio del catalogo,
  // que es el de HOY. Al editar eso esta mal: lo ya cobrado conserva su precio
  // original, asi que se veia un importe y al confirmar salia otro.
  //
  // El doc pide recalcular despues de CADA cambio del carrito, asi que se arma
  // el carrito y se pide `edit-reprice` en cada cambio. Solo en modo edicion:
  // la venta normal sigue cotizando una sola vez, al ir a pagar.
  useEffect(() => {
    if (!isEditingOrder || !editingOrderId || cartItems.length === 0) {
      setSinStock([])

      return
    }

    let cancelado = false

    // Esperar un poco: tocar "+" tres veces seguidas no son tres recalculos
    const timer = setTimeout(async () => {
      try {
        const cartResponse = await addToCartMutation.mutateAsync({
          items: cartItems.map(item => ({ variantId: item.variantId, quantity: item.quantity })),
          branchId: userBranch?.id
        })

        if (cancelado) return

        const editResponse = await editRepriceMutation.mutateAsync({
          orderId: editingOrderId,
          token: cartResponse.token
        })

        if (cancelado) return

        setCartToken(cartResponse.token)
        setRepriceData(editResponse)
        setEditInfo(editResponse)
        setKeptPrices(editResponse.keptPrices || [])
        setSinStock([])

        // Ya hay stock: el aviso anterior deja de ser cierto. Solo se limpia el
        // de stock, no un error ajeno que siga en pantalla
        setErrorMessage(prev => (prev.startsWith('Sin stock suficiente') ? '' : prev))
      } catch (error: any) {
        if (cancelado) return

        const errorMsg = error?.response?.data?.message || ''
        const ids = variantesSinStock(errorMsg)

        // El stock SI se avisa: es lo unico que el cajero puede arreglar, y
        // callarlo lo dejaba subir la cantidad creyendo que la venta iba a
        // pasar. Lo demas (un corte de red, un 500) se calla: la vista previa
        // es informativa y el error real vuelve a salir al confirmar
        if (errorMsg.includes('Insufficient stock')) {
          setSinStock(ids)
          setErrorMessage(mensajeDeStock(ids))
        }
      }
    }, 400)

    return () => {
      cancelado = true
      clearTimeout(timer)
    }

    // addToCartMutation/editRepriceMutation son estables entre renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartItems, isEditingOrder, editingOrderId])

  const verifyStockAndPrices = async () => {
    if (cartItems.length === 0) {
      setErrorMessage('El carrito está vacío')

      return
    }

    try {
      setErrorMessage('')
      setCurrentStep('VERIFYING_STOCK')
      setActiveStepIndex(1)

      const payload = {
        items: cartItems.map(item => ({
          variantId: item.variantId,
          quantity: item.quantity
        })),

        // Sin esto el carrito puede mostrar un descuento de otra sucursal, que
        // al cobrar no se aplica: el reprice si manda la sucursal
        branchId: userBranch?.id
      }

      const cartResponse = await addToCartMutation.mutateAsync(payload)

      setCartToken(cartResponse.token)

      if (isEditingOrder && editingOrderId) {
        // En edicion va `edit-reprice`, NO `reprice`: este ultimo no conoce la
        // venta y cotiza a precio de hoy, asi que si el descuento vencio entre
        // la venta y la correccion, la pantalla mostraba un total y el PATCH
        // guardaba otro. `edit-reprice` conserva el precio cobrado por producto
        // y devuelve exactamente lo que va a cobrar el PATCH.
        const editResponse = await editRepriceMutation.mutateAsync({
          orderId: editingOrderId,
          token: cartResponse.token
        })

        prefillBillingFromTransfer()

        setRepriceData(editResponse)
        setEditInfo(editResponse)
        setKeptPrices(editResponse.keptPrices || [])
        setCurrentStep('ORDER_CREATED')
        setActiveStepIndex(2)
        setShowPaymentDialog(true)
      } else {
        // Modo normal: Verificar stock y precios
        const repriceResponse = await repriceMutation.mutateAsync({
          token: cartResponse.token,
          branchTransferId: linkedTransferId ?? undefined,
          branchId: userBranch?.id
        })

        prefillBillingFromTransfer()

        setRepriceData(repriceResponse)
        setCurrentStep('ORDER_CREATED')
        setActiveStepIndex(2)
        setShowPaymentDialog(true)
      }
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || 'Error al verificar disponibilidad de productos'

      // El back avisa cuando la unidad esta reservada para un pedido: ese numero
      // es lo que el cajero necesita, no hay que reemplazar el mensaje
      // Plazo vencido: el anticipo se perdio y el pedido ya no se puede enlazar.
      // Se desenlaza solo para que el cajero pueda vender la prenda a precio normal.
      if (errorMsg.includes('el anticipo se perdió')) {
        setLinkedTransferId(null)
      }

      const reservedFor = errorMsg.match(/reservada para el pedido #(\d+)/)?.[1]

      if (reservedFor) {
        const variantId = errorMsg.match(/variante (\d+)/)?.[1]
        const variantInfo = getVariantInfo(Number(variantId))

        setErrorMessage(
          `${variantInfo?.displayName || 'Esta prenda'} está reservada para el pedido #${reservedFor}. ` +
            'Si el cliente viene a retirarlo, marque "Entregar este pedido" en la prenda antes de cobrar.'
        )
      } else if (errorMsg.includes('Insufficient stock')) {
        const ids = variantesSinStock(errorMsg)

        setSinStock(ids)
        setErrorMessage(mensajeDeStock(ids))
      } else {
        setErrorMessage(errorMsg)
      }

      setCurrentStep('BUILDING_CART')
      setActiveStepIndex(0)
    }
  }

  const handlePaymentMethodSelect = async (paymentType: 'cash' | 'card' | 'qr') => {
    // Cobrando una corrección ya guardada no hay carrito: la venta existe
    if (!cartToken && !cobrandoDiferencia) {
      setErrorMessage('No hay carrito disponible')

      return
    }

    setSelectedPayment(paymentType)

    if (orderData) {
      // La venta nueva de una edición nace sin forma de pago: hay que
      // registrarla antes de confirmar o de generar el QR. Una sola parte,
      // por todo lo que falta cobrar
      if (cobrandoDiferencia) {
        try {
          setErrorMessage('')
          await setOrderPaymentMutation.mutateAsync({
            orderId: orderData.id,
            data: { payments: [{ method: paymentType, amount: Number(aCobrar ?? orderData.totalPrice) }] }
          })
        } catch (error: any) {
          setErrorMessage(error?.response?.data?.message || 'No se pudo registrar la forma de pago')
          setSelectedPayment('')

          return
        }
      }

      if (paymentType === 'qr') {
        try {
          setErrorMessage('')
          setCurrentStep('PAYMENT')
          setActiveStepIndex(3)

          const qrResponse = await generateQRMutation.mutateAsync({
            orderId: orderData.id,
            gloss: 'PAGO TIENDA MONERO'
          })

          setQrData(qrResponse)
          setIsVerifyingPayment(true)

          // Usar expiresAt del backend si está disponible
          if (orderData.expiresAt) {
            setOrderExpiresAt(new Date(orderData.expiresAt))
          } else {
            const expirationDate = new Date()

            expirationDate.setMinutes(expirationDate.getMinutes() + 15)
            setOrderExpiresAt(expirationDate)
          }
        } catch (error: any) {
          setErrorMessage(error?.response?.data?.message || 'Error al generar código QR')
          setCurrentStep('ORDER_CREATED')
          setActiveStepIndex(2)
          setSelectedPayment('')
        }
      } else {
        // Usar expiresAt del backend si está disponible
        if (orderData.expiresAt) {
          setOrderExpiresAt(new Date(orderData.expiresAt))
        } else {
          const expirationDate = new Date()

          expirationDate.setMinutes(expirationDate.getMinutes() + 25)
          setOrderExpiresAt(expirationDate)
        }
      }

      return
    }

    try {
      setErrorMessage('')

      const payload = {
        items: cartToken,
        payment_type: paymentType,
        billing,
        ...(linkedTransferId && { branchTransferId: linkedTransferId })
      }

      const order = await createOrderMutation.mutateAsync(payload)

      setOrderData(order)

      // Usar expiresAt del backend si está disponible
      if (order.expiresAt) {
        setOrderExpiresAt(new Date(order.expiresAt))
      } else {
        // Fallback: crear fecha local si el backend no envía expiresAt
        const expirationDate = new Date()

        if (paymentType === 'qr') {
          expirationDate.setMinutes(expirationDate.getMinutes() + 15)
        } else {
          expirationDate.setMinutes(expirationDate.getMinutes() + 25)
        }

        setOrderExpiresAt(expirationDate)
      }

      if (paymentType === 'qr') {
        setCurrentStep('PAYMENT')
        setActiveStepIndex(3)

        const qrResponse = await generateQRMutation.mutateAsync({
          orderId: order.id,
          gloss: 'PAGO TIENDA MONERO'
        })

        setQrData(qrResponse)
        setIsVerifyingPayment(true)
      }
    } catch (error: any) {
      if (esErrorDeCajaCerrada(error)) {
        setErrorMessage(error.response.data.message)
        volverAPedirCaja()

        return
      }

      setErrorMessage(error?.response?.data?.message || 'Error al crear la orden')
      setSelectedPayment('')
      setCurrentStep('ORDER_CREATED')
      setActiveStepIndex(2)
    }
  }

  const confirmPayment = async () => {
    // Cobrando la diferencia ya no se edita nada: se confirma la venta nueva
    if (isEditingOrder && editingOrderId && !cobrandoDiferencia) {
      return confirmEditOrder()
    }

    if (!orderData) {
      setErrorMessage('No hay orden creada')

      return
    }

    try {
      setErrorMessage('')
      setCurrentStep('PAYMENT')
      setActiveStepIndex(3)

      await confirmOrderMutation.mutateAsync({
        orderId: orderData.id,
        data: undefined
      })

      setCurrentStep('COMPLETED')
      setShowPaymentDialog(false)
      setShowSuccessDialog(true)

      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current)
      }
    } catch (error: any) {
      if (esErrorDeCajaCerrada(error)) {
        setErrorMessage(error.response.data.message)
        volverAPedirCaja()

        return
      }

      setErrorMessage(error?.response?.data?.message || 'Error al procesar el pago')
      setCurrentStep('ORDER_CREATED')
      setActiveStepIndex(2)
    }
  }

  const confirmEditOrder = async () => {
    if (!cartToken || !editingOrderId) {
      setErrorMessage('No hay carrito o ID de orden disponible')

      return
    }

    try {
      setErrorMessage('')
      setCurrentStep('PAYMENT')
      setActiveStepIndex(3)

      const updatedOrder = await updateOrderMutation.mutateAsync({
        orderId: editingOrderId,
        items: cartToken
      })

      setNewOrderId(updatedOrder.id)

      // Desde el 01/12/2026 el guardado NO siempre termina la edición: si la
      // corrección quedó más cara, deja una venta nueva pendiente con la
      // diferencia. Si no la cobramos, la edición se deshace sola al vencer
      if (updatedOrder.nextStep === 'payment') {
        setOrderData(updatedOrder)
        setACobrar(updatedOrder.amountDue ?? null)

        if (updatedOrder.expiresAt) setOrderExpiresAt(new Date(updatedOrder.expiresAt))
        setCobrandoDiferencia(true)
        setSelectedPayment('')
        setCurrentStep('ORDER_CREATED')
        setActiveStepIndex(2)
        setShowPaymentDialog(true)

        return
      }

      setCurrentStep('COMPLETED')
      setShowPaymentDialog(false)
      setShowSuccessDialog(true)

      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current)
      }
    } catch (error: any) {
      setErrorMessage(error?.response?.data?.message || 'Error al actualizar la orden')
      setCurrentStep('ORDER_CREATED')
      setActiveStepIndex(2)
    }
  }

  // Deshacer la edición: la venta original vuelve a quedar como estaba. Sirve
  // tanto antes de guardar como con la diferencia sin cobrar (ahí el id es el
  // de la réplica, y el back lo resuelve igual)
  const cancelarEdicion = async () => {
    const id = cobrandoDiferencia && orderData ? orderData.id : editingOrderId

    if (!id) return

    try {
      await cancelEditMutation.mutateAsync(id)
      router.push('/sales/list')
    } catch (error: any) {
      setErrorMessage(error?.response?.data?.message || 'No se pudo cancelar la edición')
    }
  }

  // Cobrar repartiendo entre varios medios y/o con gift card (doc 19 §2).
  //
  // El flujo de un solo medio no cambió: ahí la venta nace con su
  // `payment_type` como siempre. Acá la venta se crea SIN forma de pago y el
  // reparto se registra después, que es la única manera de combinar medios.
  const cobrarCombinado = async (partes: ParteDePago[], giftCard?: { code: string; amount: number }) => {
    // Sin carrito solo se puede si la venta ya existe (cobro de una
    // corrección guardada): ahí no hay nada que crear, solo registrar el pago
    if (!cartToken && !orderData) {
      setErrorMessage('No hay carrito disponible')

      return
    }

    try {
      setErrorMessage('')

      // La venta puede existir ya (se volvió atrás para cambiar el reparto)
      let venta = orderData

      if (!venta) {
        venta = await createOrderMutation.mutateAsync({
          items: cartToken,
          billing,
          ...(linkedTransferId && { branchTransferId: linkedTransferId })
        })

        setOrderData(venta)

        if (venta.expiresAt) setOrderExpiresAt(new Date(venta.expiresAt))
      }

      const conPago = await setOrderPaymentMutation.mutateAsync({
        orderId: venta.id,
        data: { payments: partes, ...(giftCard ? { giftCard } : {}) }
      })

      setOrderData(conPago)

      // Con una parte por QR el banco confirma la venta: primero se cobra lo
      // demás en el mostrador y recién después se genera el QR
      if (conPago.nextStep === 'qr') {
        setSelectedPayment('qr')

        const qrResponse = await generateQRMutation.mutateAsync({
          orderId: venta.id,
          gloss: 'PAGO TIENDA MONERO'
        })

        setQrData(qrResponse)
        setIsVerifyingPayment(true)
        setCurrentStep('PAYMENT')
        setActiveStepIndex(3)

        return
      }

      // Todo se cobra en el momento: queda confirmar
      setSelectedPayment('cash')
      setCurrentStep('ORDER_CREATED')
      setActiveStepIndex(2)
    } catch (error: any) {
      setErrorMessage(error?.response?.data?.message || 'No se pudo registrar el cobro')
    }
  }

  const handleCancelOrder = async () => {
    if (!orderData) return

    try {
      await cancelOrderMutation.mutateAsync(orderData.id)
      setCurrentStep('CANCELLED')
      setShowPaymentDialog(false)
      setShowCancelDialog(false)

      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current)
      }

      setTimeout(() => {
        clearCart()
      }, 2000)
    } catch (error: any) {
      setErrorMessage(error?.response?.data?.message || 'Error al cancelar la orden')
    }
  }

  const handleOrderExpired = async () => {
    if (orderData) {
      try {
        await cancelOrderMutation.mutateAsync(orderData.id)
      } catch (error) {
        console.error('Error auto-cancelling expired order:', error)
      }
    }

    setCurrentStep('CANCELLED')
    setShowPaymentDialog(false)
    setErrorMessage('El tiempo de reserva ha expirado. La orden ha sido cancelada automáticamente.')
    setTimeout(() => {
      clearCart()
    }, 3000)
  }

  const handleClosePaymentDialog = () => {
    if (orderData && currentStep === 'ORDER_CREATED') {
      setShowCancelDialog(true)
    } else {
      setShowPaymentDialog(false)
    }
  }

  const handleCloseWithoutOrder = () => {
    // Con la diferencia sin cobrar, cerrar no deshace nada: la venta nueva
    // queda pendiente y, si nadie la cobra, la edición se deshace sola al
    // vencer. Para deshacerla ahora está "Cancelar edición"
    if (cobrandoDiferencia) {
      setErrorMessage('La corrección quedó pendiente de cobro. Cóbrela o use "Cancelar edición" para deshacerla.')
    }

    setShowPaymentDialog(false)
    setCurrentStep('BUILDING_CART')
    setActiveStepIndex(0)
    setRepriceData(null)
    setCartToken('')
    setSelectedPayment('')
    setOrderData(null)
    setTimeRemaining(0)
    setOrderExpiresAt(null)
    setQrData(null)
    setIsVerifyingPayment(false)

    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current)
    }
  }

  const calculateLocalTotals = () => {
    if (repriceData) {
      return {
        total: parseFloat(repriceData.total)
      }
    }

    return { total: 0 }
  }

  const localTotals = calculateLocalTotals()

  const isLoading =
    addToCartMutation.isPending ||
    repriceMutation.isPending ||
    createOrderMutation.isPending ||
    confirmOrderMutation.isPending ||
    cancelOrderMutation.isPending ||
    generateQRMutation.isPending

  const handleVariantsPageChange = (_: unknown, newPage: number) => {
    setVariantsPage(newPage + 1)
  }

  // Calcular el tiempo total basado en los datos del backend
  const totalDuration = useMemo(() => {
    if (orderData?.createdAt && orderData?.expiresAt) {
      const created = new Date(orderData.createdAt).getTime()
      const expires = new Date(orderData.expiresAt).getTime()

      return Math.floor((expires - created) / 1000)
    }

    // Fallback a valores por defecto
    return selectedPayment === 'qr' ? 15 * 60 : 25 * 60
  }, [orderData?.createdAt, orderData?.expiresAt, selectedPayment])

  const timerProgress = orderExpiresAt ? (timeRemaining / totalDuration) * 100 : 100

  // El back responde 409 "No tienes una caja abierta: abrela para vender |
  // confirmar la venta" cuando el cajero perdio su caja a mitad del dia (se
  // cerro sola a la medianoche, o la cerro el). Sin este corte el mensaje se
  // mostraba como un error cualquiera y el cajero no sabia que hacer.
  const esErrorDeCajaCerrada = (error: any): boolean =>
    error?.response?.status === 409 && /caja abierta/i.test(error?.response?.data?.message || '')

  // Vuelve al estado "sin caja": el POS pregunta de nuevo y, segun corresponda,
  // pide el conteo pendiente o el monto de apertura
  const volverAPedirCaja = () => {
    queryClient.invalidateQueries({ queryKey: ['dailyCash'] })
    setDailyCashModalOpen(true)
  }

  const handleSubmitCount = async () => {
    setCountError('')

    const amount = parseInt(countAmount, 10)

    if (isNaN(amount) || amount < 0) {
      setCountError('Debe ingresar un monto válido (0 o mayor)')

      return
    }

    if (!pendingCount) return

    try {
      await countDailyCash.mutateAsync({
        id: pendingCount.id,
        data: { closingAmount: String(amount), closingNote: countNote.trim() || undefined }
      })

      setCountAmount('')
      setCountNote('')
    } catch (error: any) {
      setCountError(error?.response?.data?.message || 'Error al registrar el conteo')
    }
  }

  const handleSubmitDailyCash = async () => {
    setDailyCashError('')

    const amount = parseInt(initialAmount, 10)

    if (isNaN(amount) || amount < 0) {
      setDailyCashError('Debe ingresar un monto válido (0 o mayor)')

      return
    }

    try {
      await openDailyCash.mutateAsync({
        openingAmount: String(amount)
      })

      setDailyCashModalOpen(false)
      setInitialAmount('')
    } catch (error: any) {
      console.error('Error al crear daily cash:', error)
      setDailyCashError(error?.response?.data?.message || 'Error al registrar el valor inicial')
    }
  }

  const handleSubmitCloseDailyCash = async () => {
    setCloseDailyCashError('')
    setCloseBlockedReason('')

    if (!closingAmount.trim() || !dailyCashData) {
      setCloseDailyCashError('Debe ingresar el monto de cierre')

      return
    }

    try {
      // La respuesta trae el esperado y su desglose: se muestra antes de salir
      const closed = await closeDailyCash.mutateAsync({
        id: dailyCashData.id,
        data: { closingAmount, closingNote: closingNote.trim() || undefined }
      })

      setCloseDailyCashModalOpen(false)
      setClosedCash(closed)
    } catch (error: any) {
      console.error('Error al cerrar daily cash:', error)

      const mensaje = error?.response?.data?.message || 'Error al cerrar caja'

      if (error?.response?.status === 409) {
        setCloseBlockedReason(mensaje)
        setCloseDailyCashError('')
      } else {
        setCloseDailyCashError(mensaje)
      }
    }
  }

  if (isDailyCashLoading || isPendingCountLoading) {
    return (
      <Box
        sx={{
          height: 'calc(100vh - 180px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          flexDirection: 'column'
        }}
      >
        <CircularProgress size={60} />
        <Typography sx={{ mt: 3 }}>Verificando registro del día...</Typography>
      </Box>
    )
  }

  // Caja cerrada sola a la medianoche: hay que contarla antes de abrir otra.
  // Va antes del modal de apertura porque es lo que el back exige primero
  // Caja recien cerrada: el resumen manda hasta que el cajero lo cierre. Va
  // antes que todo lo demas porque cerrar invalida `current`, que pasa a dar
  // 404, y sin esta guarda el modal de "abrir caja" aparecia encima y tapaba el
  // comprobante que el cajero tiene que leer e imprimir.
  if (closedCash) {
    return (
      <>
        <Box
          sx={{
            height: 'calc(100vh - 180px)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            bgcolor: 'background.default'
          }}
        >
          <Typography variant='h6' color='text.secondary'>
            Caja cerrada
          </Typography>
        </Box>

        <CloseCashSummaryModal dailyCash={closedCash} onClose={() => router.push(salidaTrasCerrar)} />
      </>
    )
  }

  if (pendingCount) {
    return (
      <>
        <Box
          sx={{
            height: 'calc(100vh - 180px)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            bgcolor: 'background.default'
          }}
        >
          <Typography variant='h6' color='text.secondary'>
            Cargando punto de venta...
          </Typography>
        </Box>

        <Dialog open disableEscapeKeyDown maxWidth='sm' fullWidth>
          <DialogTitle>Registrar conteo de la caja anterior</DialogTitle>
          <DialogContent>
            <Box sx={{ pt: 2 }}>
              <Alert severity='warning' sx={{ mb: 3 }}>
                Tu caja del {new Date(pendingCount.openedAt).toLocaleDateString('es-BO')} se cerró automáticamente a la
                medianoche y nadie contó el efectivo. Registrá cuánto había para poder abrir una caja nueva y vender.
              </Alert>

              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Typography variant='body2' color='text.secondary'>
                  Monto de apertura
                </Typography>
                <Typography variant='body2'>Bs {pendingCount.openingAmount}</Typography>
              </Box>

              {/* Conteo a ciegas, igual que en el cierre: el esperado no se
                  muestra hasta despues de declarar */}
              {tieneDesglosePorMedio(pendingCount) && (
                <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 3 }}>
                  En el turno se cobraron Bs {pendingCount.cardAmount} con tarjeta y Bs {pendingCount.qrAmount} por QR,
                  que no se cuentan en el cajón.
                </Typography>
              )}

              {/* La caja se cerro sola: aca se cargan los gastos y retiros que
                  quedaron sin registrar antes de contar */}
              <Box sx={{ mb: 3 }}>
                <CashExpensesPanel dailyCashId={pendingCount.id} expenses={pendingCount.expenses} />
              </Box>

              <TextField
                label='Efectivo contado (Bs)'
                type='text'
                inputMode='numeric'
                value={countAmount}
                onChange={e => setCountAmount(e.target.value.replace(/[^0-9]/g, ''))}
                fullWidth
                autoFocus
                sx={{ mb: 2 }}
                slotProps={{ htmlInput: { pattern: '[0-9]*' } }}
                error={!!countError}
                helperText={countError}
              />

              <TextField
                label='Observación (opcional)'
                value={countNote}
                onChange={e => setCountNote(e.target.value)}
                fullWidth
                multiline
                rows={2}
              />
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => router.push(salidaSinCaja)} color='secondary'>
              Salir
            </Button>
            <Button onClick={handleSubmitCount} variant='contained' color='primary' disabled={countDailyCash.isPending}>
              {countDailyCash.isPending ? 'Guardando...' : 'Registrar conteo'}
            </Button>
          </DialogActions>
        </Dialog>
      </>
    )
  }

  // Mostrar modal si no existe daily cash
  if (dailyCashModalOpen) {
    return (
      <>
        <Box
          sx={{
            height: 'calc(100vh - 180px)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            bgcolor: 'background.default'
          }}
        >
          <Typography variant='h6' color='text.secondary'>
            Cargando punto de venta...
          </Typography>
        </Box>

        <Dialog open={dailyCashModalOpen} disableEscapeKeyDown maxWidth='sm' fullWidth>
          <DialogTitle>Valor Inicial del Día</DialogTitle>
          <DialogContent>
            <Box sx={{ pt: 2 }}>
              <Alert severity='warning' sx={{ mb: 3 }}>
                Debe registrar el valor inicial de caja para el día de hoy antes de iniciar ventas
              </Alert>

              <TextField
                label='Monto Inicial (Bs)'
                type='text'
                inputMode='numeric'
                value={initialAmount}
                onChange={e => {
                  // Solo permitir enteros
                  const value = e.target.value.replace(/[^0-9]/g, '')

                  setInitialAmount(value)
                }}
                fullWidth
                autoFocus
                slotProps={{
                  htmlInput: {
                    pattern: '[0-9]*'
                  }
                }}
                error={!!dailyCashError}
                helperText={dailyCashError}
              />
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => router.push(salidaSinCaja)} color='secondary'>
              Cancelar
            </Button>
            <Button
              onClick={handleSubmitDailyCash}
              variant='contained'
              color='primary'
              disabled={openDailyCash.isPending}
            >
              {openDailyCash.isPending ? 'Guardando...' : 'Registrar'}
            </Button>
          </DialogActions>
        </Dialog>
      </>
    )
  }

  return (
    <Box
      sx={{ height: 'calc(100vh - 180px)', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}
    >
      {errorMessage && (
        <Box sx={{ px: 3, pt: 2 }}>
          <Alert severity='error' onClose={() => setErrorMessage('')}>
            {errorMessage}
          </Alert>
        </Box>
      )}

      {/* La gift card escaneada queda a la vista hasta que se cobre: si no, el
          cajero no sabe si el lector la tomó */}
      {giftCardEscaneada && (
        <Box sx={{ px: 3, pt: 2 }}>
          <Alert severity='success' icon={<i className='tabler-gift' />} onClose={() => setGiftCardEscaneada(null)}>
            Gift card <strong>{giftCardEscaneada.card.maskedCode}</strong> · saldo{' '}
            <strong>Bs {Number(giftCardEscaneada.card.available).toFixed(2)}</strong>. Se aplica al cobrar, en
            &quot;Pagar con varios medios o gift card&quot;.
          </Alert>
        </Box>
      )}

      {dailyCashData && (
        <Box
          sx={{
            px: 3,
            pt: 2,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          {/* En una sola linea para no robarle alto al catalogo: el rotulo
              chico al lado y el monto —lo unico que el cajero mira durante el
              turno— destacado */}
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
            <Typography variant='caption' color='text.secondary'>
              Caja abierta con
            </Typography>
            <Typography variant='h6' fontWeight='bold' color='primary.main'>
              Bs {dailyCashData.openingAmount}
            </Typography>
          </Box>

          {/* Los dos van en primary y a tamaño normal: son las acciones de caja
              del turno y antes, chiquitos y en gris, se perdian en la barra */}
          <Box sx={{ display: 'flex', gap: 2 }}>
            {/* En el momento del gasto, no al cerrar: si el cajero paga un taxi
                a media tarde, lo registra ahi mismo y no tiene que acordarse */}
            <Button
              color='primary'
              variant='contained'
              startIcon={<i className='tabler-receipt-2' />}
              onClick={() => setGastosModalOpen(true)}
            >
              Gasto / Retiro
            </Button>

            <Button
              color='primary'
              variant='contained'
              startIcon={<i className='tabler-lock' />}
              onClick={() => setCloseDailyCashModalOpen(true)}
            >
              Cerrar Caja
            </Button>
          </Box>
        </Box>
      )}

      <Box sx={{ flex: 1, p: 3, overflow: 'hidden' }}>
        <Grid container spacing={3} sx={{ height: '100%' }}>
          <Grid item xs={12} md={8} sx={{ height: '100%' }}>
            <ProductCatalog
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              onSearchSubmit={procesarBusqueda}
              cartItemsCount={cartItems.length}
              activeStepIndex={activeStepIndex}
              steps={steps}
              isLoading={isLoadingVariants || isLoading}
              variants={allFlattenedVariants}
              pickupByVariant={pickupByVariant}
              linkedTransferId={linkedTransferId}
              onToggleLink={transferId => setLinkedTransferId(prev => (prev === transferId ? null : transferId))}
              variantsPage={variantsPage}
              variantsLimit={variantsLimit}
              totalVariants={variantsData?.meta?.total || 0}
              onPageChange={handleVariantsPageChange}
              onProductClick={addToCart}
            />
          </Grid>

          <Grid item xs={12} md={4} sx={{ height: '100%' }}>
            <ShoppingCart
              cartItems={cartItems}
              orderData={orderData}
              repriceData={repriceData}
              currentStep={currentStep}
              isLoading={isLoading || isLoadingEditingOrder}
              onClearCart={clearCart}
              onRemoveItem={removeFromCart}
              onUpdateQuantity={updateQuantity}
              paidQuantities={paidQuantities}
              onProceedToPayment={verifyStockAndPrices}
              isEditingOrder={isEditingOrder}
              editingOrderId={editingOrderId}
              outOfStockVariantIds={sinStock}
              minimoDeLaEdicion={editInfo?.minimumTotal ?? null}
              porDebajoDelMinimo={!!editInfo?.belowMinimum}
              diferenciaACobrar={editInfo?.amountDue ?? null}
              diferenciaBloqueada={!!editInfo?.differenceBlocked}
              onCancelEdit={cancelarEdicion}
            />
          </Grid>
        </Grid>
      </Box>

      {/* Diálogo de pago.
          `onCobroCombinado` va también cuando se cobra una diferencia: sin eso,
          el mismo cobro ofrecía medios distintos según si se venía de corregir
          en el POS o del listado de ventas */}
      <PaymentDialog
        open={showPaymentDialog}
        orderData={orderData}
        repriceData={repriceData}
        selectedPayment={selectedPayment}
        timeRemaining={timeRemaining}
        timerProgress={timerProgress}
        currentStep={currentStep}
        isLoading={isLoading}
        paymentMethods={paymentMethods}
        qrData={qrData}
        onClose={handleCloseWithoutOrder}
        onPaymentSelect={handlePaymentMethodSelect}
        onConfirmPayment={confirmPayment}
        onCancelOrder={() => setShowCancelDialog(true)}
        isEditingOrder={isEditingOrder && !cobrandoDiferencia}
        montoACobrar={cobrandoDiferencia ? Number(aCobrar ?? 0) : null}
        onCobroCombinado={isEditingOrder && !cobrandoDiferencia ? undefined : cobrarCombinado}
        codigoGiftCardEscaneado={giftCardEscaneada?.texto ?? null}
        onCancelEdit={cancelarEdicion}
        keptPrices={keptPrices}
        editingOrderId={editingOrderId}
        billing={billing}
        onBillingChange={setBilling}
      />

      <CancelDialog
        open={showCancelDialog}
        orderData={orderData}
        isLoading={isLoading}
        onClose={() => setShowCancelDialog(false)}
        onConfirm={handleCancelOrder}
      />

      <SuccessDialog
        open={showSuccessDialog}
        orderData={orderData}
        onAccept={() => {
          setShowSuccessDialog(false)

          if (isEditingOrder && newOrderId) {
            router.push(`/sales/list?showOrderId=${newOrderId}`)
          } else {
            clearCart()
          }
        }}
        onViewSales={() => router.push('/sales/list')}
        isEditingOrder={isEditingOrder}
        editingOrderId={editingOrderId}
        billing={billing}
      />

      {/* Gastos y retiros durante el turno. El mismo panel que se ve al cerrar
          y al contar: una sola forma de registrarlos */}
      <Dialog open={gastosModalOpen} onClose={() => setGastosModalOpen(false)} maxWidth='xs' fullWidth>
        <DialogTitle>Gastos y retiros</DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 2 }}>
            {dailyCashData && <CashExpensesPanel dailyCashId={dailyCashData.id} expenses={dailyCashData.expenses} />}

            {dailyCashData?.summary && (
              <Alert severity='info' sx={{ mt: 3 }}>
                Se descuentan del efectivo que tiene que haber en el cajón al cerrar.
              </Alert>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant='contained' onClick={() => setGastosModalOpen(false)}>
            Listo
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={closeDailyCashModalOpen} maxWidth='sm' fullWidth>
        <DialogTitle>Cerrar Caja</DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 2, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {closeBlockedReason && <Alert severity='warning'>{closeBlockedReason}</Alert>}

            {/* CONTEO A CIEGAS: a proposito NO se muestra el efectivo cobrado
                ni el esperado en el cajon. Viendolos, el cajero puede declarar
                el esperado exacto y quedarse con un sobrante sin que figure.
                Los dos salen despues, en el resumen del cierre.
                Tarjeta y QR si se muestran: no se cuentan en el cajon, y saberlo
                evita que los sume por error a lo que declara. */}
            {dailyCashData?.summary && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Typography variant='caption' color='text.secondary'>
                  COBRADO SIN EFECTIVO (no va en el cajón)
                </Typography>
                <Box className='flex items-center justify-between'>
                  <Typography variant='body2'>Tarjeta</Typography>
                  <Typography variant='body2'>Bs {dailyCashData.summary.byMethod.card}</Typography>
                </Box>
                <Box className='flex items-center justify-between'>
                  <Typography variant='body2'>QR</Typography>
                  <Typography variant='body2'>Bs {dailyCashData.summary.byMethod.qr}</Typography>
                </Box>
              </Box>
            )}

            {/* Gastos y retiros antes de contar: lo que salio del cajon y no
                es una venta. Registrarlos aca baja el esperado, asi el conteo
                no sale con un faltante por algo que ya se sabia */}
            {dailyCashData && (
              <>
                <Divider />
                <CashExpensesPanel dailyCashId={dailyCashData.id} expenses={dailyCashData.expenses} />
              </>
            )}

            <Alert severity='info'>
              Contá el efectivo del cajón y registralo. El esperado y la diferencia se muestran al cerrar.
            </Alert>

            <TextField
              label='Efectivo contado (Bs)'
              helperText={closeDailyCashError || 'Solo se registra el efectivo contado'}
              type='text'
              inputMode='decimal'
              value={closingAmount}
              onChange={e => setClosingAmount(e.target.value.replace(/[^0-9.]/g, ''))}
              fullWidth
              autoFocus
              error={!!closeDailyCashError}
            />

            <TextField
              label='Nota (opcional)'
              value={closingNote}
              onChange={e => setClosingNote(e.target.value)}
              fullWidth
              multiline
              rows={2}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setCloseDailyCashModalOpen(false)}
            color='secondary'
            disabled={closeDailyCash.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleSubmitCloseDailyCash}
            variant='contained'
            color='primary'
            disabled={closeDailyCash.isPending}
          >
            {closeDailyCash.isPending ? 'Cerrando...' : 'Confirmar Cierre'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default PointOfSale
