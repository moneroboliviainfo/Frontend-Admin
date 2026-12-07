// services/cartService.ts

import { apiClient } from '@/libs/axios'
import type { Branch as BranchWithSiat } from '@/types/api/branch'
import type {
  CartRequest,
  CartResponse,
  RepriceResponse,
  EditRepriceResponse,
  Order,
  CreateOrderRequest,
  ConfirmOrderRequest,
  ConfirmOrderResponse,
  CancelOrderResponse,
  EditOrderResponse,
  OrderPaymentRequest,
  OrderPaymentResponse,
  OrdersListParams,
  OrdersListResponse,
  OrdersPendingCount,
  GenerateQRRequest,
  GenerateQRResponse,
  VerifyPaymentResponse,
  BillingInfo,
  BillingSearchResponse,
  ParametricasResponse,
  ParametricasRequest,
  ActividadesResponse,
  VerificarNitResponse,
  VerificarNitRequest,
  Branch,
  FacturarRequest,
  FacturarResponse,
  Factura,
  Cufd,
  Cafc,
  CafcCreateRequest,
  FacturarContingenciaRequest,
  EventoSignificativo,
  EventoSignificativoRequest,
  Paquete,
  PaqueteContingenciaRequest,
  PaquetesListResponse,
  PaquetesListParams,
  CufdByCafc,
  EventoByCafc,
  FacturacionOnlineRequest,
  FacturacionListParams,
  FacturacionListResponse
} from '@/types/api/sales'

class CartServiceClass {
  //Agregar items al carrito
  async addToCart(data: CartRequest): Promise<CartResponse> {
    const response = await apiClient.post<CartResponse>('/api/cart?type=in_store', data)

    return response.data
  }

  //  Verificar disponibilidad y obtener precios actualizados

  // branchTransferId enlaza la venta con un pedido recibido, para que su unidad
  // reservada cuente como disponible. El back lo IGNORA si no va branchId.
  // Vista previa de una venta EN EDICION. No usar `repriceCart` ahi: no conoce
  // la venta y cotiza a precio de hoy, asi que la pantalla mostraria un total
  // distinto del que termina guardando el PATCH.
  //
  // Solo funciona con la venta ya en CANCELLED_FOR_EDIT (si no, 404): el
  // cancel-for-edit va antes.
  async editRepriceCart(orderId: number, token: string): Promise<EditRepriceResponse> {
    const response = await apiClient.post<EditRepriceResponse>(`/api/orders/${orderId}/edit-reprice`, {
      items: token
    })

    return response.data
  }

  async repriceCart(token: string, branchTransferId?: number, branchId?: number): Promise<RepriceResponse> {
    const response = await apiClient.post<RepriceResponse>('/api/orders/reprice', {
      items: token,
      type: 'in_store',
      ...(branchId && { branchId }),
      ...(branchTransferId && { branchTransferId })
    })

    return response.data
  }

  //Crear orden

  async createOrder(data: CreateOrderRequest): Promise<Order> {
    const response = await apiClient.post<Order>('/api/orders/in-store', data)

    return response.data
  }

  //Confirmar orden y pagar

  async confirmOrder(orderId: number, data?: ConfirmOrderRequest): Promise<ConfirmOrderResponse> {
    const response = await apiClient.post<ConfirmOrderResponse>(`/api/orders/confirm/${orderId}`, data || {})

    return response.data
  }

  async cancelOrder(orderId: number): Promise<CancelOrderResponse> {
    const response = await apiClient.post<CancelOrderResponse>(`/api/orders/cancel/${orderId}`)

    return response.data
  }

  async getOrders(params: OrdersListParams): Promise<OrdersListResponse> {
    const response = await apiClient.get<OrdersListResponse>('/api/orders', { params })

    return response.data
  }

  async sendOrder(orderId: number, trackingCode?: string): Promise<Order> {
    const payload = trackingCode ? { trackingCode } : {}
    const response = await apiClient.put<Order>(`/api/orders/change-status/${orderId}`, payload)

    return response.data
  }

  // Generar código QR para pago
  async generateQR(data: GenerateQRRequest): Promise<GenerateQRResponse> {
    const response = await apiClient.post<GenerateQRResponse>('/api/payments/generate-qr', data)

    return response.data
  }

  // Verificar si el pago con QR fue completado
  async verifyPayment(paymentId: string): Promise<VerifyPaymentResponse> {
    const response = await apiClient.get<VerifyPaymentResponse>(`/api/payments/verify/${paymentId}`)

    return response.data
  }

  // Ventas en linea pagadas y sin enviar. Sin branchId un ADMIN/SUPERVISOR
  // cuenta TODAS las sucursales (a diferencia de GET /orders, que exige una);
  // MANAGER/CASHIER cuentan siempre la suya y el parametro se ignora
  async getPendingCount(branchId?: number): Promise<OrdersPendingCount> {
    const response = await apiClient.get<OrdersPendingCount>('/api/orders/pending-count', {
      params: branchId ? { branchId } : {}
    })

    return response.data
  }

  // Exportar órdenes a Excel
  async exportToExcel(params: OrdersListParams): Promise<Blob> {
    const response = await apiClient.get('/api/orders/export/exel', {
      params,
      responseType: 'blob'
    })

    return response.data
  }

  // Cancelar orden para editar
  async cancelOrderForEdit(orderId: number): Promise<Order> {
    const response = await apiClient.post<Order>(`/api/orders/cancel-for-edit/${orderId}`)

    return response.data
  }

  // Obtener una orden específica
  async getOrder(orderId: number): Promise<Order> {
    const response = await apiClient.get<Order>(`/api/orders/${orderId}`)

    return response.data
  }

  // Actualizar orden (editar items)
  // Guardar la edicion. Desde el 01/12/2026 acepta la venta tal como esta
  // (`sent`/`paid`): ya no hay que anularla antes con cancel-for-edit.
  //
  // Responde la REPLICA (otra orden) y `nextStep`: con 'payment' quedo
  // pendiente y hay que cobrarle la diferencia; con 'done' ya esta
  async updateOrder(orderId: number, items: string): Promise<EditOrderResponse> {
    const response = await apiClient.patch<EditOrderResponse>(`/api/orders/${orderId}`, { items })

    return response.data
  }

  // Deshacer una edicion que todavia no se cobro. Sirve el id de la venta
  // original o el de la replica; es idempotente
  async cancelEdit(orderId: number): Promise<Order> {
    const response = await apiClient.post<Order>(`/api/orders/${orderId}/cancel-edit`)

    return response.data
  }

  // El reparto del cobro de una venta pendiente. Se puede repetir mientras no
  // se confirme: cada llamada reemplaza el reparto entero
  async setOrderPayment(orderId: number, data: OrderPaymentRequest): Promise<OrderPaymentResponse> {
    const response = await apiClient.put<OrderPaymentResponse>(`/api/orders/${orderId}/payment`, data)

    return response.data
  }

  // Buscar datos de facturación por CI
  async searchBilling(ci: string): Promise<BillingSearchResponse | null> {
    const response = await apiClient.get<BillingSearchResponse>(`/api/billing/${ci}`)

    return response.data
  }

  // Crear o actualizar datos de facturación (upsert)
  async createOrUpdateBilling(data: BillingInfo): Promise<BillingSearchResponse> {
    const response = await apiClient.post<BillingSearchResponse>('/api/billing', data)

    return response.data
  }

  // Obtener tipos de documento de identidad del SIAT
  // `branchId`: obligatorio para ADMIN/SUPERVISOR (?branchId=, si no 403); M/C
  // usan siempre la suya y lo omiten (doc 10 — ya no se elige por codigoSucursal)
  async getTiposDocumentoIdentidad(branchId?: number): Promise<ParametricasResponse> {
    const response = await apiClient.post<ParametricasResponse>(
      '/api/catalogos/parametricas',
      { metodo: 'sincronizarParametricaTipoDocumentoIdentidad' } as ParametricasRequest,
      { params: { ...(branchId && { branchId }) } }
    )

    return response.data
  }

  // Obtener tipos de eventos significativos del SIAT
  async getEventosSignificativosParametricas(branchId?: number): Promise<ParametricasResponse> {
    const response = await apiClient.post<ParametricasResponse>(
      '/api/catalogos/parametricas',
      { metodo: 'sincronizarParametricaEventosSignificativos' } as ParametricasRequest,
      { params: { ...(branchId && { branchId }) } }
    )

    return response.data
  }

  // Obtener actividades económicas del SIAT
  async getActividades(branchId?: number): Promise<ActividadesResponse> {
    const response = await apiClient.post<ActividadesResponse>(
      '/api/catalogos/parametricas',
      { metodo: 'sincronizarActividades' } as ParametricasRequest,
      { params: { ...(branchId && { branchId }) } }
    )

    return response.data
  }

  // Verificar NIT con el SIAT
  async verificarNit(nit: number, branchId?: number): Promise<VerificarNitResponse> {
    const response = await apiClient.post<VerificarNitResponse>(
      '/api/codigos/verificar-nit',
      { nitParaVerificacion: nit } as VerificarNitRequest,
      { params: { ...(branchId && { branchId }) } }
    )

    return response.data
  }

  // Obtener lista de sucursales
  // Las de solo facturacion NO vienen sin el parametro: para facturar hay que
  // pedirlas aparte y juntarlas (doc 07)
  async getBranches(type?: 'billing_only'): Promise<Branch[]> {
    // El endpoint devuelve { data, meta }. Antes se devolvia `response.data`
    // entero, asi que quien hacia .find() sobre el resultado recibia un objeto:
    // el selector quedaba vacio. Se tolera tambien un arreglo pelado por si
    // alguna version responde asi.
    const response = await apiClient.get<BranchWithSiat[] | { data: BranchWithSiat[] }>('/api/branches', {
      params: type ? { type } : undefined
    })

    const body = response.data
    const list = Array.isArray(body) ? body : (body?.data ?? [])

    // El endpoint anida los datos SIAT en `siatBranch`; el tipo `Branch` de este
    // modulo los espera planos. Se aplanan acá para no tocar las 4 pantallas
    // que ya los leen asi.
    return list.map(branch => ({
      ...(branch.siatBranch || {}),
      ...branch,
      id: branch.id,
      name: branch.name
    })) as unknown as Branch[]
  }

  // Emitir factura para una orden
  async facturar(orderId: number, data: FacturarRequest): Promise<FacturarResponse> {
    const response = await apiClient.post<FacturarResponse>(`/api/orders/${orderId}/facturar`, data)

    return response.data
  }

  // Obtener lista de CUFDs
  async getCufds(branchId?: number, codigoPuntoVenta?: number): Promise<Cufd[]> {
    const response = await apiClient.get<Cufd[]>('/api/codigos/cufd/all', {
      params: { ...(branchId && { branchId }), ...(codigoPuntoVenta !== undefined && { codigoPuntoVenta }) }
    })

    return response.data
  }

  // Obtener lista de CAFCs
  async getCafcs(): Promise<Cafc[]> {
    const response = await apiClient.get<Cafc[]>('/api/cafc')

    return response.data
  }

  // Crear nuevo CAFC
  async createCafc(data: CafcCreateRequest): Promise<Cafc> {
    const response = await apiClient.post<Cafc>('/api/cafc', data)

    return response.data
  }

  // Emitir factura por contingencia
  async facturarContingencia(orderId: number, data: FacturarContingenciaRequest): Promise<Factura> {
    const response = await apiClient.post<Factura>(`/api/orders/${orderId}/facturar-contingencia`, data)

    return response.data
  }

  // ============ SIAT: Eventos Significativos ============

  // Obtener lista de eventos significativos
  async getEventosSignificativos(): Promise<EventoSignificativo[]> {
    const response = await apiClient.get<EventoSignificativo[]>('/api/operaciones/evento-significativo')

    return response.data
  }

  // Obtener eventos significativos por sucursal y punto de venta
  async getEventosSignificativosBySucursal(
    branchId?: number,
    codigoPuntoVenta?: number
  ): Promise<EventoSignificativo[]> {
    const response = await apiClient.get<EventoSignificativo[]>('/api/operaciones/evento-significativo', {
      params: { ...(branchId && { branchId }), ...(codigoPuntoVenta !== undefined && { codigoPuntoVenta }) }
    })

    return response.data
  }

  // Registrar nuevo evento significativo
  async crearEventoSignificativo(
    data: EventoSignificativoRequest,
    branchId?: number,
    codigoPuntoVenta?: number
  ): Promise<EventoSignificativo> {
    const response = await apiClient.post<EventoSignificativo>('/api/operaciones/evento-significativo', data, {
      params: { ...(branchId && { branchId }), ...(codigoPuntoVenta !== undefined && { codigoPuntoVenta }) }
    })

    return response.data
  }

  // ============ SIAT: Paquetes de Contingencia ============

  // Obtener lista de paquetes
  async getPaquetes(params: PaquetesListParams = {}): Promise<PaquetesListResponse> {
    const response = await apiClient.get<PaquetesListResponse>('/api/paquetes', {
      params: {
        ...(params.branchId && { branchId: params.branchId }),
        ...(params.codigoPuntoVenta !== undefined && { codigoPuntoVenta: params.codigoPuntoVenta }),
        page: params.page ?? 1,
        limit: params.limit ?? 10
      }
    })

    return response.data
  }

  // Obtener un paquete específico
  async getPaquete(id: number): Promise<Paquete> {
    const response = await apiClient.get<Paquete>(`/api/paquetes/${id}`)

    return response.data
  }

  // Crear paquete de contingencia
  async crearPaqueteContingencia(data: PaqueteContingenciaRequest): Promise<Paquete> {
    const response = await apiClient.post<Paquete>('/api/paquetes/contingencia', data)

    return response.data
  }

  // Obtener CUFDs disponibles por CAFC para paquetes de contingencia
  async getCufdsByCafc(cafc: string): Promise<CufdByCafc[]> {
    const response = await apiClient.get<CufdByCafc[]>(`/api/paquetes/contingencia/${cafc}/cufds`)

    return response.data
  }

  // Obtener eventos significativos disponibles por CAFC para paquetes de contingencia
  async getEventosByCafc(
    cafc: string,
    branchId?: number,
    codigoPuntoVenta?: number
  ): Promise<EventoByCafc[]> {
    const response = await apiClient.get<EventoByCafc[]>(`/api/paquetes/contingencia/${cafc}/eventos`, {
      params: { ...(branchId && { branchId }), ...(codigoPuntoVenta !== undefined && { codigoPuntoVenta }) }
    })

    return response.data
  }

  // Enviar paquete a SIAT para validación
  async validarPaquete(paqueteId: number): Promise<Paquete> {
    const response = await apiClient.post<Paquete>(`/api/paquetes/validacion/${paqueteId}`)

    return response.data
  }

  // Anular factura
  async anularFactura(facturaId: number, codigoMotivo: number): Promise<Factura> {
    const response = await apiClient.post<Factura>('/api/facturacion/facturacion/anulacion', {
      codigoMotivo,
      facturaId
    })

    return response.data
  }

  // Revertir anulación de factura (solo se puede usar una vez por factura)
  async revertirAnulacion(facturaId: number): Promise<Factura> {
    const response = await apiClient.post<Factura>('/api/facturacion/facturacion/reversion', {
      facturaId
    })

    return response.data
  }

  // ============ Facturación Online (otras sucursales) ============

  // Emitir factura online para otras sucursales
  async facturarOnline(
    data: FacturacionOnlineRequest,
    branchId?: number,
    codigoPuntoVenta?: number
  ): Promise<FacturarResponse> {
    const response = await apiClient.post<FacturarResponse>('/api/facturacion/facturacion/online', data, {
      params: { ...(branchId && { branchId }), ...(codigoPuntoVenta !== undefined && { codigoPuntoVenta }) }
    })

    return response.data
  }

  // Listar facturas de una sucursal
  async getFacturas(params: FacturacionListParams): Promise<FacturacionListResponse> {
    const response = await apiClient.get<FacturacionListResponse>('/api/facturacion/facturacion', {
      params: {
        branchId: params.branchId,

        // Solo si se pide uno puntual: sin el vienen todos los puntos de venta
        ...(params.codigoPuntoVenta !== undefined && { codigoPuntoVenta: params.codigoPuntoVenta }),
        search: params.search,
        page: params.page ?? 1,
        limit: params.limit ?? 10,
        fechaInicio: params.fechaInicio,
        fechaFin: params.fechaFin
      }
    })

    return response.data
  }
}

export const cartService = new CartServiceClass()
