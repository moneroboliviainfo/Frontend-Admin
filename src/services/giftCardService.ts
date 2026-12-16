import { apiClient } from '@/libs/axios'
import type { GenerateQRResponse } from '@/types/api/sales'
import type {
  CreateGiftCardRequest,
  GiftCard,
  GiftCardExportParams,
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

  // Excel de gift cards: tres hojas (una fila por gift card con sus totales,
  // el seguimiento por tipo y cada uso en una venta). Se baja como blob, igual
  // que el de ventas y el de cajas
  async exportToExcel(params: GiftCardExportParams = {}): Promise<Blob> {
    const response = await apiClient.get('/api/gift-cards/export/exel', { params, responseType: 'blob' })

    return response.data as Blob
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

  // Reenviar la tarjeta AL MISMO correo: el cliente no la encontro, cayo en
  // spam. Solo una activa (409 si no); si el servidor de correo falla, 503
  async resend(id: number): Promise<GiftCard & { sentTo: string }> {
    const response = await apiClient.post<GiftCard & { sentTo: string }>(`/api/gift-cards/${id}/resend`)

    return response.data
  }

  // El enlace de wa.me para mandarle la tarjeta al celular guardado, con el
  // mensaje ya escrito. El personal no elige el numero ni ve el enlace: lo
  // arma el back y el front solo lo abre (doc 18 §13)
  async whatsappUrl(id: number): Promise<{ id: number; phone: string; whatsappSentAt: string; whatsappUrl: string }> {
    const response = await apiClient.post<{
      id: number
      phone: string
      whatsappSentAt: string
      whatsappUrl: string
    }>(`/api/gift-cards/${id}/whatsapp`)

    return response.data
  }

  // Corregir un correo mal tipeado y reenviarle la tarjeta al nuevo. Solo
  // ADMIN/SUPERVISOR y con nota: si el personal de caja pudiera cambiarlo,
  // podria mandarse la tarjeta a si mismo
  async updateEmail(id: number, data: { email: string; note: string }): Promise<GiftCard & { sentTo: string | null }> {
    const response = await apiClient.patch<GiftCard & { sentTo: string | null }>(
      `/api/gift-cards/${id}/email`,
      data
    )

    return response.data
  }

  // Corregir el celular (o cargarlo en una vendida antes del 15/12/2026, que
  // no tiene). Solo ADMIN/SUPERVISOR y con nota, por el mismo motivo que el
  // correo: con el celular se manda la tarjeta por WhatsApp
  async updatePhone(id: number, data: { phone: string; note: string }): Promise<GiftCard> {
    const response = await apiClient.patch<GiftCard>(`/api/gift-cards/${id}/phone`, data)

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
