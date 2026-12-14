'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { giftCardTypeService } from '@/services/giftCardTypeService'
import type {
  GiftCardTypeListParams,
  GiftCardTypePreviewRequest,
  GiftCardTypeRequest
} from '@/types/api/giftCardTypes'

export const useGiftCardTypes = (params: GiftCardTypeListParams = {}, enabled = true) => {
  return useQuery({
    queryKey: ['gift-card-types', params],
    queryFn: () => giftCardTypeService.list(params),

    // El catalogo cambia poco y el POS lo pide en cada venta
    staleTime: 1000 * 60 * 5,
    enabled
  })
}

export const useCreateGiftCardType = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: GiftCardTypeRequest) => giftCardTypeService.create(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gift-card-types'] })
  })
}

export const useUpdateGiftCardType = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: GiftCardTypeRequest }) => giftCardTypeService.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gift-card-types'] })
  })
}

// No guarda nada: solo devuelve la imagen para mirarla antes de guardar
export const usePreviewGiftCardType = () => {
  return useMutation({
    mutationFn: (data: GiftCardTypePreviewRequest) => giftCardTypeService.preview(data)
  })
}

export const useUploadGiftCardTypeImage = () => {
  return useMutation({
    mutationFn: (file: File) => giftCardTypeService.uploadImage(file)
  })
}
