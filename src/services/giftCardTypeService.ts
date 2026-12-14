import { apiClient } from '@/libs/axios'
import { convertImageToWebp } from '@/utils/convertImageToWebp'
import type {
  GiftCardType,
  GiftCardTypeListParams,
  GiftCardTypePreviewRequest,
  GiftCardTypeRequest
} from '@/types/api/giftCardTypes'

// El catalogo de tipos de gift card (doc 18 §10). Leer es de A/S/M/C (el POS
// necesita la lista para vender); crear y editar, solo de A/S.
class GiftCardTypeService {
  async list(params: GiftCardTypeListParams = {}): Promise<GiftCardType[]> {
    const response = await apiClient.get<GiftCardType[] | { data: GiftCardType[] }>('/api/gift-card-types', {
      params
    })

    // El endpoint devuelve el arreglo pelado; se contempla el envoltorio por
    // las dudas, como en el resto de los servicios
    return Array.isArray(response.data) ? response.data : response.data.data
  }

  async getOne(id: number): Promise<GiftCardType> {
    const response = await apiClient.get<GiftCardType>(`/api/gift-card-types/${id}`)

    return response.data
  }

  async create(data: GiftCardTypeRequest): Promise<GiftCardType> {
    const response = await apiClient.post<GiftCardType>('/api/gift-card-types', data)

    return response.data
  }

  // Solo viaja lo que se manda: el back deja el resto como estaba
  async update(id: number, data: GiftCardTypeRequest): Promise<GiftCardType> {
    const response = await apiClient.patch<GiftCardType>(`/api/gift-card-types/${id}`, data)

    return response.data
  }

  // La imagen de la tarjeta como quedaria, sin guardar nada. Devuelve el JPEG
  async preview(data: GiftCardTypePreviewRequest): Promise<Blob> {
    const response = await apiClient.post('/api/gift-card-types/preview', data, { responseType: 'blob' })

    return response.data as Blob
  }

  // Las imagenes se suben aparte y al tipo se le manda la URL que devuelve.
  // El back solo acepta webp, asi que se convierte antes (igual que en
  // productos y banners)
  async uploadImage(file: File): Promise<string> {
    const formData = new FormData()

    formData.append('files', await convertImageToWebp(file))

    const response = await apiClient.post<string[]>('/api/multimedia', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })

    return response.data[0]
  }
}

export const giftCardTypeService = new GiftCardTypeService()
