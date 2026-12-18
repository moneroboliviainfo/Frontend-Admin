// El QR de una gift card lleva el ENLACE de su página
// (`{FRONTEND_URL}/w/gift-cards/v/<token de 32>`), y el lector lo teclea como
// un teclado. Las teclas con Shift son las que más se pierden o se cambian:
// "@s://" en vez de "https://", "/" como "7" en un teclado en español, todo en
// mayúsculas con Bloq Mayús. Basta con "gift-cards" + 32 caracteres al final;
// el back acepta lo mismo (doc 18 §3, 16/12)
export const GIFT_CARD_LINK = /gift-cards.*[A-Za-z0-9_-]{32}\/?$/i

// Para saber que el lector está escribiendo un enlace de gift card (todavía
// incompleto) y no buscarlo como prenda mientras tanto
export const pareceEnlaceDeGiftCard = (texto: string) => /gift-cards/i.test(texto)
