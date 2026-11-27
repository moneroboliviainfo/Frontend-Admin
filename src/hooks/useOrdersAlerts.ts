'use client'

import { useQuery } from '@tanstack/react-query'

import { cartService } from '@/services/salesService'
import { useBranchContext } from '@/contexts/BranchContext'
import type { OrdersPendingCount } from '@/types/api/sales'

const vacio: OrdersPendingCount = {
  toShip: 0,
  toShipFedex: 0,
  fedexNeedsNewTracking: 0,
  oldestPaidAt: null,
  orderIds: []
}

// Ventas en linea cobradas que todavia nadie despacho: lo unico de Ventas que
// espera una accion. No hay websockets, asi que se consulta cada 5 minutos.
//
// Mas seguido no sirve: una venta online no se despacha en el momento, y el
// numero baja solo al marcarla enviada (esa accion invalida ['orders'], que
// incluye esta consulta).
//
// La sucursal: MANAGER/CASHIER cuentan siempre la suya (el parametro se
// ignora); ADMIN/SUPERVISOR, la del selector de la navbar, o TODAS si no hay
// ninguna elegida.
export const useOrdersAlerts = () => {
  const { selectedBranchId, isAdmin } = useBranchContext()

  const branchId = isAdmin ? (selectedBranchId ?? undefined) : undefined

  const { data } = useQuery({
    queryKey: ['orders', 'pending-count', branchId],
    queryFn: () => cartService.getPendingCount(branchId),
    refetchInterval: 5 * 60 * 1000,
    staleTime: 5 * 60 * 1000
  })

  return data || vacio
}

export const toShipHint = (count: number) =>
  `${count === 1 ? '1 venta en línea pagada espera' : `${count} ventas en línea pagadas esperan`} despacho.`

// Cuanto hace que espera la mas vieja, para que un "4" no se vea igual
// cuando llego hace un rato que cuando lleva tres dias
export const esperaDesde = (oldestPaidAt: string | null): string => {
  if (!oldestPaidAt) return ''

  const horas = Math.floor((Date.now() - new Date(oldestPaidAt).getTime()) / 3600000)

  if (horas < 1) return 'hace menos de una hora'
  if (horas < 24) return `hace ${horas} h`

  const dias = Math.floor(horas / 24)

  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`
}
