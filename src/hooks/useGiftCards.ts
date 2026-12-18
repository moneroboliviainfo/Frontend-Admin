'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { giftCardService } from '@/services/giftCardService'
import type { CreateGiftCardRequest, GiftCardListParams, VoidGiftCardRequest } from '@/types/api/giftCards'

// Todo lo que cambia una gift card invalida la lista y el detalle: el saldo
// y el estado los calcula el back, nunca el front
const refrescar = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: ['gift-cards'] })

  // Vender y anular mueven plata de la caja de quien lo hace
  queryClient.invalidateQueries({ queryKey: ['dailyCash'] })
}

export const useGiftCards = (params: GiftCardListParams = {}, enabled = true) => {
  return useQuery({
    queryKey: ['gift-cards', params],
    queryFn: () => giftCardService.list(params),
    staleTime: 30000,
    enabled
  })
}

// El detalle. Solo el por-id trae `redemptions` (donde se gasto) y el codigo
// completo: la fila del listado no los tiene.
//
// `preguntando` lo deja recargando cada 3 s, con tope: sirve mientras espera
// el pago de su QR (el banco le avisa al back, no al front) y mientras aparece
// la factura de emision, que se emite en paralelo a la venta. Sin tope, una
// factura que fallo dejaba la pantalla preguntando para siempre
export const useGiftCard = (id: number | null, preguntando = false) => {
  return useQuery({
    queryKey: ['gift-cards', 'detalle', id],
    queryFn: () => giftCardService.getOne(id!),
    enabled: !!id,

    // Mientras se pueda pagar (hasta 25 min, doc 18 §2.4) se sigue preguntando
    // sin tope: el plazo ya pone el límite. El tope queda para la factura
    refetchInterval: query => {
      if (!preguntando) return false

      const actual = query.state.data

      if (actual?.status === 'pending_payment' && !actual.paymentExpired) return 3000

      return query.state.dataUpdateCount < 20 ? 3000 : false
    }
  })
}

// Buscar por codigo. Es una mutacion y no una query porque el codigo lo
// escribe el cajero y se consulta cuando el decide: en vivo seria una
// peticion por letra
export const useGiftCardLookup = () => {
  return useMutation({
    mutationFn: (code: string) => giftCardService.lookup(code)
  })
}

export const useSellGiftCard = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: CreateGiftCardRequest) => giftCardService.create(data),
    onSuccess: () => refrescar(queryClient)
  })
}

export const useGiftCardQr = () => {
  return useMutation({
    mutationFn: ({ id, gloss }: { id: number; gloss?: string }) => giftCardService.generateQr(id, gloss)
  })
}

export const useCancelGiftCard = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: number) => giftCardService.cancel(id),
    onSuccess: () => refrescar(queryClient)
  })
}

export const useVoidGiftCard = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: VoidGiftCardRequest }) => giftCardService.void(id, data),
    onSuccess: () => refrescar(queryClient)
  })
}

export const useResendGiftCard = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: number) => giftCardService.resend(id),
    onSuccess: () => refrescar(queryClient)
  })
}

export const useUpdateGiftCardPhone = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: { phone: string; note: string } }) =>
      giftCardService.updatePhone(id, data),
    onSuccess: () => refrescar(queryClient)
  })
}

export const useGiftCardWhatsapp = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: number) => giftCardService.whatsappUrl(id),

    // Queda registrado quien la mando y cuando: el detalle lo muestra
    onSuccess: () => refrescar(queryClient)
  })
}

export const useUpdateGiftCardEmail = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: { email: string; note: string } }) =>
      giftCardService.updateEmail(id, data),
    onSuccess: () => refrescar(queryClient)
  })
}

export const useFacturarGiftCard = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, contingencia }: { id: number; contingencia?: boolean }) =>
      giftCardService.facturar(id, contingencia),
    onSuccess: () => refrescar(queryClient)
  })
}
