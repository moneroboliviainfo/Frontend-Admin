// Montos de la factura impresa: los usan la hoja (invoicePrinter) y la termica
// Bluetooth (bluetoothPrinter), para que las dos digan lo mismo.
//
// Reglas del SIAT (y del back, doc 07 "Gift card y pagos mixtos"):
//   SUBTOTAL      = suma de los subTotal de cada linea (ya con su descuento)
//   DESCUENTO     = descuentoAdicional (descuento sobre toda la venta, p. ej. el
//                   bono de una gift card)
//   TOTAL         = montoTotal
//   MONTO A PAGAR = montoTotal - montoGiftCard (lo pagado con gift card ya pago
//                   IVA al venderse la tarjeta). Antes se imprimia montoTotal
//   BASE IVA      = montoTotalSujetoIva (lo calcula el back)
//
// El detalle del cobro (efectivo / tarjeta / QR) NO esta en la factura: sale de
// la venta (cashPaid, cardPaid, qrPaid). Solo se imprime si suma exactamente lo
// facturado; si no (una edicion cuyo cobro es solo la diferencia, un pedido con
// anticipo), se imprime solo el medio, sin montos, para no mostrar cifras que
// no cierran.

import type { Factura, Order } from '@/types/api/sales'

export type CobroLinea = { nombre: string; monto: number | null }

const toNumber = (value: unknown): number => {
  const parsed = parseFloat(String(value ?? ''))

  return Number.isFinite(parsed) ? parsed : 0
}

const redondear = (value: number) => Math.round(value * 100) / 100

export const totalesDeFactura = (factura: Factura) => {
  const subtotal = redondear(factura.detalles.reduce((acc, item) => acc + item.subTotal, 0))
  const giftCard = factura.montoGiftCard || 0

  return {
    subtotal,
    descuento: factura.descuentoAdicional || 0,
    total: factura.montoTotal,
    giftCard,
    montoAPagar: redondear(factura.montoTotal - giftCard),
    baseIva: factura.montoTotalSujetoIva
  }
}

// Descuento de una linea: el SIAT lo trae en montoDescuento. Si no lo trae pero
// la cuenta no cierra (cantidad x precio > subTotal), el descuento es la diferencia
export const descuentoDeLinea = (detalle: Factura['detalles'][number]) => {
  const informado = detalle.montoDescuento || 0

  if (informado > 0) return informado

  const diferencia = redondear(detalle.cantidad * detalle.precioUnitario - detalle.subTotal)

  return diferencia > 0 ? diferencia : 0
}

// Codigos SIAT de metodo de pago documentados por el back (doc 07). El datafono
// del POS se factura como efectivo: el SIAT pide el numero de tarjeta
const METODOS_SIAT: Record<number, string[]> = {
  1: ['Efectivo'],
  2: ['Tarjeta'],
  7: ['QR / Transferencia'],
  27: ['Gift card'],
  10: ['Efectivo', 'Tarjeta'],
  35: ['Efectivo', 'Gift card']
}

export const cobroDeFactura = (factura: Factura, order?: Order | null): CobroLinea[] => {
  const venta = order ?? factura.order ?? null
  const { total } = totalesDeFactura(factura)

  if (venta) {
    const lineas: CobroLinea[] = [
      { nombre: 'Efectivo', monto: toNumber(venta.cashPaid) },
      { nombre: 'Tarjeta', monto: toNumber(venta.cardPaid) },
      { nombre: 'QR', monto: toNumber(venta.qrPaid) },
      { nombre: 'Gift card', monto: factura.montoGiftCard || 0 }
    ].filter(linea => (linea.monto ?? 0) > 0)

    const suma = redondear(lineas.reduce((acc, linea) => acc + (linea.monto ?? 0), 0))

    // Solo con montos si cierra con lo facturado
    if (lineas.length > 0 && Math.abs(suma - total) < 0.01) return lineas

    // No cierra: los medios que se usaron, sin montos
    if (lineas.length > 0) return lineas.map(linea => ({ nombre: linea.nombre, monto: null }))
  }

  // Sin la venta: lo que dice el codigo SIAT. Un solo medio = el total entero
  const nombres = factura.codigoMetodoPago ? METODOS_SIAT[factura.codigoMetodoPago] : undefined

  if (!nombres) return []

  return nombres.length === 1 ? [{ nombre: nombres[0], monto: total }] : nombres.map(nombre => ({ nombre, monto: null }))
}
