import { apiClient } from '@/libs/axios'
import type { GenerateQRResponse } from '@/types/api/sales'
import type {
  CreateGiftCardRequest,
  GiftCard,
  GiftCardListParams,
  GiftCardListResponse,
  VoidGiftCardRequest
} from '@/types/api/giftCards'

// Gift cards (doc 18): valor prepagado al portador. Se venden en tienda y en
// la web; se usan en tienda como parte del pago de una venta.
class GiftCardService {
  // Vender. Con efectivo o tarjeta queda activa en el acto y la respuesta
  // trae el CODIGO COMPLETO para entregarselo al cliente; con QR queda
  // esperando el pago y sin codigo
  async create(data: CreateGiftCardRequest): Promise<GiftCard> {
    const response = await apiClient.post<GiftCard>('/api/gift-cards', data)

    return response.data
  }

  // Buscar por codigo para ver saldo y estado antes de cobrar o de anular.
  //
  // El codigo va en el body y no en la URL (quedaria en logs). El back lo
  // acepta con o sin guiones, en mayusculas o minusculas, y busca en TODAS
  // las sucursales: una gift card se usa donde sea
  async lookup(code: string): Promise<GiftCard> {
    const response = await apiClient.post<GiftCard>('/api/gift-cards/lookup', { code })

    return response.data
  }

  async list(params: GiftCardListParams = {}): Promise<GiftCardListResponse> {
    const response = await apiClient.get<GiftCardListResponse>('/api/gift-cards', { params })

    return response.data
  }

  async getOne(id: number): Promise<GiftCard> {
    const response = await apiClient.get<GiftCard>(`/api/gift-cards/${id}`)

    return response.data
  }

  // El QR de una vendida por QR. El pago entra en la caja de quien lo genera,
  // y mientras ese QR siga vivo esa caja no se puede cerrar a mano
  async generateQr(id: number, gloss?: string): Promise<GenerateQRResponse> {
    const response = await apiClient.post<GenerateQRResponse>(`/api/payments/generate-qr/gift-card/${id}`, {
      ...(gloss ? { gloss } : {})
    })

    return response.data
  }

  // Descartar una que espera el pago y no se va a pagar: si no, su QR vivo
  // traba el cierre de la caja. No hay plata ni factura de por medio
  async cancel(id: number): Promise<GiftCard> {
    const response = await apiClient.post<GiftCard>(`/api/gift-cards/${id}/cancel`)

    return response.data
  }

  // Anular: anula la factura en SIAT y devuelve el monto en efectivo de la
  // caja de quien anula. Puede tardar unos segundos por SIAT
  async void(id: number, data: VoidGiftCardRequest): Promise<GiftCard> {
    const response = await apiClient.post<GiftCard>(`/api/gift-cards/${id}/void`, data)

    return response.data
  }

  // La factura de emision se emite sola al cobrarse; esto es solo para
  // reintentarla si quedo en null
  async facturar(id: number, contingencia = false): Promise<GiftCard> {
    const ruta = contingencia ? 'facturar-contingencia' : 'facturar'
    const response = await apiClient.post<GiftCard>(`/api/gift-cards/${id}/${ruta}`)

    return response.data
  }
}

export const giftCardService = new GiftCardService()
