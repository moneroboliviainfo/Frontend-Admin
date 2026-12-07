import type { Factura } from '@/types/api/sales'

// El back manda los decimales como texto ("12.50"). Los impresores hacen cuentas
// y .toFixed() sobre estos campos: con texto, el subtotal concatenaba en vez de
// sumar y .toFixed() rompia la impresion a la mitad (el encabezado ya habia salido).
// Se normaliza la factura entera, detalles incluidos, antes de imprimir.
const toNumber = (value: unknown): number => {
  const parsed = parseFloat(String(value ?? ''))

  return Number.isFinite(parsed) ? parsed : 0
}

export const normalizeFactura = (factura: Factura): Factura => ({
  ...factura,
  montoTotal: toNumber(factura.montoTotal),
  montoTotalSujetoIva: toNumber(factura.montoTotalSujetoIva),
  descuentoAdicional: toNumber(factura.descuentoAdicional),
  montoGiftCard: toNumber(factura.montoGiftCard),
  detalles: (factura.detalles || []).map(detalle => ({
    ...detalle,
    cantidad: toNumber(detalle.cantidad),
    precioUnitario: toNumber(detalle.precioUnitario),
    montoDescuento: toNumber(detalle.montoDescuento),
    subTotal: toNumber(detalle.subTotal)
  }))
})

// La factura tal como la manda el back (decimales y codigos como texto) pasada
// al tipo que esperan los impresores.
//
// Es la misma conversion que hacian a mano el detalle de una venta y la lista
// de facturas. Importa mas de lo que parece: `codigoEmision` se compara con
// `=== 1` para decidir la leyenda de "en linea" o "fuera de linea", y con el
// texto "1" esa comparacion siempre daba falso
export const facturaParaImprimir = (raw: any): Factura => ({
  ...raw,
  nitEmisor: toNumber(raw.nitEmisor),
  montoTotal: toNumber(raw.montoTotal),
  montoTotalSujetoIva: toNumber(raw.montoTotalSujetoIva),
  tipoCambio: toNumber(raw.tipoCambio),
  montoTotalMoneda: toNumber(raw.montoTotalMoneda),
  montoGiftCard: raw.montoGiftCard === null || raw.montoGiftCard === undefined ? null : toNumber(raw.montoGiftCard),
  descuentoAdicional: toNumber(raw.descuentoAdicional),
  codigoEmision: toNumber(raw.codigoEmision) || 1,
  codigoDescripcion: raw.codigoDescripcion || '',
  codigoEstado: toNumber(raw.codigoEstado),
  codigoRecepcion: raw.codigoRecepcion || '',
  transaccion: raw.transaccion || false,
  fechaRespuesta: raw.fechaRespuesta || '',
  detalles: (raw.detalles || []).map((detalle: any) => ({
    ...detalle,
    cantidad: toNumber(detalle.cantidad),
    precioUnitario: toNumber(detalle.precioUnitario),
    subTotal: toNumber(detalle.subTotal),
    montoDescuento: detalle.montoDescuento === null || detalle.montoDescuento === undefined ? null : toNumber(detalle.montoDescuento)
  }))
})
