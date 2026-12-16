'use client'

// Mandarle la gift card al cliente por WhatsApp (doc 18 §13).
//
// El backend arma el enlace `wa.me` con el celular guardado y el mensaje ya
// escrito; acá solo se abre. Dos cosas que no son negociables:
//
//   1. El enlace NO se muestra, no se guarda en el estado ni se escribe en un
//      log o un toast: lleva adentro el enlace de la tarjeta, que vale lo
//      mismo que el código. Por eso la respuesta se usa y se descarta.
//
//   2. La pestaña se abre EN EL CLIC, vacía, y recién después se le pone la
//      URL. Un `window.open` llamado después del `await` ya no cuenta como
//      gesto del usuario y el navegador lo bloquea.
//
// El WhatsApp que esté abierto en ese equipo tiene que ser el de la tienda:
// el mensaje sale desde ahí.

import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'

import { useGiftCardWhatsapp } from '@/hooks/useGiftCards'
import type { GiftCard } from '@/types/api/giftCards'

type Props = {
  giftCard: GiftCard
  size?: 'small' | 'medium'
  variant?: 'text' | 'outlined' | 'contained'
  onMessage?: (mensaje: string, severidad: 'success' | 'error') => void
}

const WhatsappGiftCardButton = ({ giftCard, size = 'small', variant = 'outlined', onMessage }: Props) => {
  const mandar = useGiftCardWhatsapp()

  // Lo calcula el back: activa, sin vencer, sin usar y con celular. Si no se
  // puede, el botón no existe en vez de fallar al apretarlo
  if (!giftCard.canSendWhatsapp) return null

  const enviar = async () => {
    const pestania = window.open('', '_blank')

    try {
      const { whatsappUrl } = await mandar.mutateAsync(giftCard.id)

      if (pestania) pestania.location.href = whatsappUrl
      else window.location.href = whatsappUrl
    } catch (error: any) {
      pestania?.close()
      onMessage?.(error?.response?.data?.message || 'No se pudo armar el mensaje de WhatsApp', 'error')
    }
  }

  return (
    <Button
      size={size}
      variant={variant}
      color='success'
      disabled={mandar.isPending}
      startIcon={mandar.isPending ? <CircularProgress size={14} /> : <i className='tabler-brand-whatsapp' />}
      onClick={enviar}
    >
      {mandar.isPending ? 'Abriendo...' : 'Enviar por WhatsApp'}
    </Button>
  )
}

export default WhatsappGiftCardButton
