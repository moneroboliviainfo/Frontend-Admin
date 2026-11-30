'use client'

import { useCentralWarehouse, usePendingCount } from '@/hooks/useBranchTransfers'
import { useUserRole } from '@/hooks/useUserRole'

// Lo que dentro de Bodega Central necesita al admin: envios de la bodega cerrados con
// faltantes que nadie reviso. Solo ADMIN/SUPERVISOR los resuelven.
// "En camino" no cuenta: espera a la tienda, no al admin.
// Lo usan el menu lateral y la pestaña Envios: comparten la misma consulta (cada 30 s)
export const useCentralWarehouseAlerts = () => {
  const { isAdminLike } = useUserRole()

  const { data: warehouse } = useCentralWarehouse(isAdminLike)

  // Son dos preguntas distintas al mismo endpoint, no se pueden unir:
  //
  //   con ?branchId=<bodega> → "envios que salen de la bodega": de ahi sale
  //     pendingReview (los que llegaron con faltantes sin revisar)
  //   sin branchId           → la vista de la central: ahi
  //     replenishmentRequestsPending cuenta cuantas TIENDAS esperan ser atendidas
  //     (con branchId, ese campo responde otra cosa: doc 15 §3)
  const { data: deLaBodega } = usePendingCount(warehouse?.id, isAdminLike && !!warehouse?.id)
  const { data: deLaCentral } = usePendingCount(undefined, isAdminLike)

  // enabled: false no alcanza: la tienda usa la misma clave (pending-count sin branchId) en
  // Reposiciones y Pedidos, y useQuery devuelve lo que haya en cache aunque este apagado.
  // Para la tienda replenishmentRequestsPending = 1 es "tengo mi reposicion abierta", que no es
  // una accion suya (espera a la central, doc 15 §3): no se avisa
  if (!isAdminLike) return { pendingReview: 0, replenishmentRequestsPending: 0, returnsToReceive: 0 }

  return {
    pendingReview: deLaBodega?.pendingReview || 0,
    replenishmentRequestsPending: deLaCentral?.replenishmentRequestsPending || 0,

    // Devoluciones de las tiendas en camino a la bodega
    returnsToReceive: deLaCentral?.returnsToReceive ?? 0
  }
}

// Un envio de la central solo puede tener faltantes una vez recibido (lo que no salio de la
// bodega no es faltante, doc 11 §6), por eso la indicacion apunta a "Recibidos"
export const pendingReviewHint = (count: number) =>
  `${count === 1 ? '1 reposición llegó' : `${count} reposiciones llegaron`} con faltantes. Revíselas en Reposiciones.`

export const replenishmentsHint = (count: number) =>
  `${count === 1 ? '1 tienda pidió' : `${count} tiendas pidieron`} reposición. Aténdalas en Reposiciones.`

export const returnsHint = (count: number) =>
  `${count === 1 ? '1 devolución viene' : `${count} devoluciones vienen`} en camino a la bodega.`
