export interface Settings {
  id: number

  // Plazo para que el cliente retire su pedido (1 a 365).
  // `branchRequestHoldDays` se quito el 24/11/2026 junto con los pedidos sin
  // cobro con cliente (mandarlo da 400)
  branchRequestPickupDays: number

  // Dias que se puede editar O CANCELAR una venta cobrada, contando el dia
  // de la venta como el dia 0 (0 a 365, por defecto 10; 0 = solo el mismo
  // dia). No se congela en la venta: cambiarlo vale para todas, tambien las
  // ya hechas (doc 19 §6.0)
  saleEditDays: number

  // --- Gift cards (doc 18 §1), desde el 01/12/2026 ---

  // Interruptor de la VENTA. Apagado, vender da 409; las ya pagadas se
  // siguen usando siempre: el cliente pago por ellas
  giftCardsEnabled: boolean

  // Vigencia desde que se cobra. null = no vence. Solo afecta a las que se
  // cobren desde ahora
  giftCardValidityMonths: number | null

  // OBSOLETO desde el 09/12/2026: el monto lo define cada tipo de gift card
  // (fijo o un rango). El back lo sigue mandando; el front ya no lo usa
  giftCardMinAmount: string | number

  // Codigos SIAT de la factura de emision, que define el contador. SIN los
  // DOS no se puede vender, aunque este encendido: la venta se factura sola
  giftCardCodigoProductoSin: number | null
  giftCardUnidadMedida: number | null

  updatedAt: string | null
  updatedBy: { id: number; name: string } | null
}

export interface UpdateSettingsRequest {
  branchRequestPickupDays?: number
  saleEditDays?: number
  giftCardsEnabled?: boolean
  giftCardValidityMonths?: number | null
  giftCardCodigoProductoSin?: number | null
  giftCardUnidadMedida?: number | null
}
