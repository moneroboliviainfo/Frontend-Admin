export interface Settings {
  id: number

  // Plazo para que el cliente retire su pedido (1 a 365). Es el unico ajuste:
  // `branchRequestHoldDays` se quito el 24/11/2026 junto con los pedidos sin
  // cobro con cliente (mandarlo da 400)
  branchRequestPickupDays: number

  updatedAt: string | null
  updatedBy: { id: number; name: string } | null
}

export interface UpdateSettingsRequest {
  branchRequestPickupDays?: number
}
