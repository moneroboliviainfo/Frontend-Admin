// En que sucursal vale un descuento.
//
// Desde el 06/11/2026 un descuento se asigna a sucursales y canales concretos.
// `appliesInStore` / `appliesOnline` quedaron OBSOLETOS: son un resumen
// —"aplica en ese canal de alguna sucursal"— y con ellos el POS de la sucursal
// B mostraba el precio rebajado de un descuento que era solo de la A, y
// despues cobraba el precio lleno. No se usan ni para decidir ni de respaldo.
//
// Ojo con un caso que parece raro: el listado de variantes de una sucursal
// solo esconde el descuento si no aplica en NINGUN canal de esa sucursal, asi
// que un descuento que es solo de la web igual llega al POS. Por eso hay que
// mirar el canal, no alcanza con que `discount` exista.
//
// El precio final siempre lo calcula el back con la sucursal de la venta: esto
// es solo para que la pantalla muestre lo mismo que se va a cobrar.

import type { ProductDiscount } from '@/types/api/variants'

export const aplicaEnSucursal = (
  discount: ProductDiscount | null | undefined,
  branchId: number | null | undefined,
  channel: 'in_store' | 'online' = 'in_store'
): boolean => {
  // `discount` viene null cuando no esta vigente (inactivo o fuera de fechas)
  if (!discount?.branches || !branchId) return false

  return discount.branches.some(b => b.branchId === branchId && b.channel === channel)
}
