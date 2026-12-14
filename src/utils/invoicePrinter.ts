import type { Factura, Order } from '@/types/api/sales'
import { normalizeFactura } from './normalizeFactura'
import { cobroDeFactura, descuentoDeLinea, totalesDeFactura } from './invoiceAmounts'

// Convertir número a palabras en español boliviano
const unidades = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE']
const decenas = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA']

const especiales = [
  'DIEZ',
  'ONCE',
  'DOCE',
  'TRECE',
  'CATORCE',
  'QUINCE',
  'DIECISEIS',
  'DIECISIETE',
  'DIECIOCHO',
  'DIECINUEVE'
]

const centenas = [
  '',
  'CIENTO',
  'DOSCIENTOS',
  'TRESCIENTOS',
  'CUATROCIENTOS',
  'QUINIENTOS',
  'SEISCIENTOS',
  'SETECIENTOS',
  'OCHOCIENTOS',
  'NOVECIENTOS'
]

const convertirMenorMil = (n: number): string => {
  if (n === 0) return ''
  if (n === 100) return 'CIEN'

  let resultado = ''

  const c = Math.floor(n / 100)
  const resto = n % 100

  if (c > 0) {
    resultado += centenas[c] + ' '
  }

  if (resto >= 10 && resto <= 19) {
    resultado += especiales[resto - 10]
  } else {
    const d = Math.floor(resto / 10)
    const u = resto % 10

    if (d > 0) {
      if (d === 2 && u > 0) {
        resultado += 'VEINTI' + unidades[u].toLowerCase().toUpperCase()
      } else {
        resultado += decenas[d]
        if (u > 0) resultado += ' Y ' + unidades[u]
      }
    } else if (u > 0) {
      resultado += unidades[u]
    }
  }

  return resultado.trim()
}

const numeroALetras = (monto: number): string => {
  if (monto === 0) return 'CERO'

  const entero = Math.floor(monto)
  const centavos = Math.round((monto - entero) * 100)

  let resultado = ''

  if (entero >= 1000000) {
    const millones = Math.floor(entero / 1000000)
    const restoMillones = entero % 1000000

    if (millones === 1) {
      resultado += 'UN MILLON '
    } else {
      resultado += convertirMenorMil(millones) + ' MILLONES '
    }

    if (restoMillones > 0) {
      if (restoMillones >= 1000) {
        const miles = Math.floor(restoMillones / 1000)
        const restoMiles = restoMillones % 1000

        if (miles === 1) {
          resultado += 'MIL '
        } else {
          resultado += convertirMenorMil(miles) + ' MIL '
        }

        if (restoMiles > 0) {
          resultado += convertirMenorMil(restoMiles)
        }
      } else {
        resultado += convertirMenorMil(restoMillones)
      }
    }
  } else if (entero >= 1000) {
    const miles = Math.floor(entero / 1000)
    const restoMiles = entero % 1000

    if (miles === 1) {
      resultado += 'MIL '
    } else {
      resultado += convertirMenorMil(miles) + ' MIL '
    }

    if (restoMiles > 0) {
      resultado += convertirMenorMil(restoMiles)
    }
  } else {
    resultado = convertirMenorMil(entero)
  }

  resultado = resultado.trim() + ' ' + centavos.toString().padStart(2, '0') + '/100'

  return resultado
}

const formatDate = (dateString: string): string => {
  const date = new Date(dateString)

  return date.toLocaleDateString('es-BO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/La_Paz'
  })
}

const formatTime = (dateString: string): string => {
  const date = new Date(dateString)

  return date.toLocaleTimeString('es-BO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/La_Paz'
  })
}

const getUnidadMedidaLabel = (codigo: number): string => {
  // Catálogo SIAT - sincronizarParametricaUnidadMedida
  const unidades: Record<number, string> = {
    1: 'BOBINAS',
    2: 'BALDE',
    3: 'BARRILES',
    4: 'BOLSA',
    5: 'BOTELLAS',
    6: 'CAJA',
    7: 'CARTONES',
    8: 'CENTIMETRO CUADRADO',
    9: 'CENTIMETRO CUBICO',
    10: 'CENTIMETRO LINEAL',
    11: 'CIENTO DE UNIDADES',
    12: 'CILINDRO',
    13: 'CONOS',
    14: 'DOCENA',
    15: 'FARDO',
    16: 'GALON INGLES',
    17: 'GRAMO',
    18: 'GRUESA',
    19: 'HECTOLITRO',
    20: 'HOJA',
    21: 'JUEGO',
    22: 'KILOGRAMO',
    23: 'KILOMETRO',
    24: 'KILOVATIO HORA',
    25: 'KIT',
    26: 'LATAS',
    27: 'LIBRAS',
    28: 'LITRO',
    29: 'MEGAWATT HORA',
    30: 'METRO',
    31: 'METRO CUADRADO',
    32: 'METRO CUBICO',
    33: 'MILIGRAMOS',
    34: 'MILILITRO',
    35: 'MILIMETRO',
    36: 'MILIMETRO CUADRADO',
    37: 'MILIMETRO CUBICO',
    38: 'MILLARES',
    39: 'MILLON DE UNIDADES',
    40: 'ONZAS',
    41: 'PALETAS',
    42: 'PAQUETE',
    43: 'PAR',
    44: 'PIES',
    45: 'PIES CUADRADOS',
    46: 'PIES CUBICOS',
    47: 'PIEZAS',
    48: 'PLACAS',
    49: 'PLIEGO',
    50: 'PULGADAS',
    51: 'RESMA',
    52: 'TAMBOR',
    53: 'TONELADA CORTA',
    54: 'TONELADA LARGA',
    55: 'TONELADAS',
    56: 'TUBOS',
    57: 'UNIDAD (BIENES)',
    58: 'UNIDAD (SERVICIOS)',
    59: 'US GALON (3,7843 L)',
    60: 'YARDA',
    61: 'YARDA CUADRADA',
    62: 'OTRO',
    63: 'ONZA TROY',
    64: 'LIBRA FINA',
    65: 'DISPLAY',
    66: 'BULTO',
    67: 'DIAS',
    68: 'MESES',
    69: 'QUINTAL',
    70: 'ROLLO',
    71: 'HORAS',
    72: 'AGUJA',
    73: 'AMPOLLA',
    74: 'BIDÓN',
    75: 'BOLSA',
    76: 'CAPSULA',
    77: 'CARTUCHO',
    78: 'COMPRIMIDO',
    79: 'ESTUCHE',
    80: 'FRASCO',
    81: 'JERINGA',
    82: 'MINI BOTELLA',
    83: 'SACHET',
    84: 'TABLETA',
    85: 'TERMO',
    86: 'TUBO',
    87: 'BARRIL (EEUU) 60 F',
    88: 'BARRIL [42 GALONES(EEUU)]',
    89: 'METRO CUBICO 68F VOL',
    90: 'MIL PIES CUBICOS 14696 PSI',
    91: 'MIL PIES CUBICOS 14696 PSI 68FAH',
    92: 'MILLAR DE PIES CUBICOS (1000 PC)',
    93: 'MILLONES DE PIES CUBICOS (1000000 PC)',
    94: 'MILLONES DE BTU (1000000 BTU)',
    95: 'UNIDAD TERMICA BRITANICA (TI)',
    96: 'POMO',
    97: 'VASO',
    98: 'TETRAPACK',
    99: 'CARTOLA',
    100: 'JABA',
    101: 'YARDA',
    102: 'BANDEJA',
    103: 'TURRIL',
    104: 'BLISTER',
    105: 'TIRA',
    106: 'MEGAWATT',
    107: 'KILOWATT',
    108: 'AMORTIZACION',
    109: 'OVULOS',
    110: 'SUPOSITORIOS',
    111: 'SOBRES',
    112: 'VIAL',
    113: 'HECTAREAS',
    114: 'ARROBA',
    115: 'AEROSOL',
    116: 'BARRA',
    117: 'CONJUNTO',
    118: 'FANEGA',
    119: 'PACK',
    120: 'PIPETA',
    121: 'POTE',
    122: 'PASTILLA',
    123: 'TONELADA METRICA',
    124: 'EQUIPOS',
    125: 'PIE TABLAR',
    126: 'KILATES'
  }

  return unidades[codigo] || 'UNIDAD'
}

// `order` es la venta facturada: de ahi sale cuanto se cobro con cada medio.
// Opcional: sin ella (facturas manuales, listado SIAT) se usa el codigo de
// metodo de pago de la factura (ver invoiceAmounts)
export const generateInvoiceHTML = (factura: Factura, order?: Order | null): string => {
  const fechaEmision = formatDate(factura.fechaEmision)
  const horaEmision = formatTime(factura.fechaEmision)
  const totales = totalesDeFactura(factura)

  // "Son:" es lo que el cliente paga: con gift card, el total menos lo de la tarjeta
  const montoEnLetras = numeroALetras(totales.montoAPagar)
  const cobro = cobroDeFactura(factura, order)

  const cobroHTML = cobro.length
    ? `
      <div class="cobro-section">
        <div class="cobro-title">FORMA DE PAGO</div>
        ${cobro
          .map(
            linea =>
              `<div class="total-row"><span class="total-label">${linea.nombre}${linea.monto === null ? '' : ' Bs'}</span><span class="total-value">${linea.monto === null ? '' : linea.monto.toFixed(2)}</span></div>`
          )
          .join('')}
      </div>`
    : ''

  // Generar HTML de detalles
  const detallesHTML = factura.detalles
    .map(detalle => {
      const descuento = descuentoDeLinea(detalle)

      // Formato SIAT: cantidad X precio - descuento = subtotal de la linea. El
      // descuento del producto va aca, en su linea, no en el DESCUENTO de abajo
      // (ese es el descuento sobre toda la venta)
      return `
        <div class="detalle-item">
          <div class="detalle-producto">${detalle.codigoProducto} - ${detalle.descripcion}</div>
          <div class="detalle-unidad">Unidad de Medida: ${getUnidadMedidaLabel(detalle.unidadMedida)}</div>
          <div class="detalle-calculo">
            <span>${detalle.cantidad.toFixed(2)} X ${detalle.precioUnitario.toFixed(2)} - ${descuento.toFixed(2)}</span>
            <span>${detalle.subTotal.toFixed(2)}</span>
          </div>
        </div>
      `
    })
    .join('')

  // URL del SIAT para verificación de factura
  const siatVerificationUrl = `https://siat.impuestos.gob.bo/consulta/QR?nit=${factura.nitEmisor}&cuf=${factura.cuf}&numero=${factura.numeroFactura}&t=2`

  // URL para generar QR (codificando la URL del SIAT)
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(siatVerificationUrl)}`

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>Factura #${factura.numeroFactura}</title>
      <style>
        @page {
          size: 80mm auto;
          margin: 0;
        }

        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }

        body {
          font-family: Arial, Helvetica, sans-serif;
          font-size: 12px;
          font-weight: bold;
          width: 70mm;
          padding: 2mm 3mm 2mm 4mm;
          color: #000;
          background: #fff;
          margin: 0;
          line-height: 1.3;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        @media screen {
          html {
            background: #f5f5f5;
            min-height: 100vh;
            padding: 20px;
          }
          body {
            transform: scale(2);
            transform-origin: top center;
            margin: 30px auto;
            box-shadow: 0 2px 10px rgba(0,0,0,0.2);
            border-radius: 4px;
            background: #fff;
          }
        }

        @media print {
          body {
            transform: none;
            margin: 0;
            margin-left: -0.2mm;
            padding-left: 0;
            font-weight: bold;
          }
        }

        .header {
          text-align: center;
          margin-bottom: 3px;
        }

        .title {
          font-size: 16px;
          font-weight: bold;
          line-height: 1.1;
        }

        .company-name {
          font-size: 13px;
          margin: 2px 0 1px;
        }

        .branch-info {
          font-size: 11px;
          line-height: 1.2;
        }

        .separator {
          border-top: 1px dashed #000;
          margin: 4px 0;
        }

        .section-center {
          text-align: center;
          margin: 2px 0;
        }

        .section-center .label {
          font-size: 12px;
        }

        .section-center .value {
          font-size: 14px;
        }

        .section-center .value-large {
          font-size: 18px;
        }

        .cuf-section {
          text-align: center;
          margin: 2px 0;
        }

        .cuf-label {
          font-size: 12px;
        }

        .cuf-value {
          font-size: 10px;
          word-break: break-all;
          line-height: 1.2;
          margin-top: 1px;
        }

        .cliente-section {
          margin: 3px 0;
          text-align: left;
        }

        .info-row {
          font-size: 11px;
          margin: 1px 0;
          line-height: 1.1;
        }

        .detalle-section {
          margin: 3px 0;
        }

        .detalle-title {
          text-align: center;
          font-size: 12px;
          padding: 2px 0;
          border-top: 1px dashed #000;
          border-bottom: 1px dashed #000;
        }

        .detalle-item {
          margin: 2px 0;
        }

        .detalle-producto {
          font-size: 11px;
        }

        .detalle-unidad {
          font-size: 10px;
          margin: 0;
        }

        .detalle-calculo {
          display: flex;
          justify-content: space-between;
          font-size: 11px;
        }

        .totales {
          border-top: 1px dashed #000;
          margin-top: 3px;
          padding-top: 2px;
        }

        .total-row {
          display: flex;
          justify-content: flex-end;
          font-size: 11px;
          margin: 1px 0;
        }

        .total-row .total-label {
          text-align: right;
        }

        .total-row .total-value {
          width: 60px;
          text-align: right;
        }

        .total-row.bold {
          font-size: 12px;
        }

        .cobro-section {
          border-top: 1px dashed #000;
          margin-top: 3px;
          padding-top: 2px;
        }

        .cobro-title {
          font-size: 11px;
          text-align: center;
          margin-bottom: 1px;
        }

        .monto-letras {
          font-size: 11px;
          margin: 3px 0;
          text-align: left;
        }

        .leyenda-section {
          border-top: 1px dashed #000;
          margin-top: 3px;
          padding-top: 3px;
          text-align: center;
        }

        .leyenda-title {
          font-size: 10px;
          line-height: 1.2;
          margin-bottom: 3px;
        }

        .leyenda-text {
          font-size: 10px;
          line-height: 1.2;
          margin-bottom: 3px;
        }

        .leyenda-documento {
          font-size: 9px;
          line-height: 1.2;
          margin-top: 2px;
        }

        .qr-container {
          text-align: center;
          margin: 8px 0 4px;
        }

        .qr-container img {
          width: 100px;
          height: 100px;
        }

        .print-footer {
          margin-top: 15mm;
          text-align: center;
          font-size: 6px;
          color: #ccc;
          padding-bottom: 3mm;
        }

        .print-footer-line {
          border-top: 1px dashed #ccc;
          width: 50%;
          margin: 0 auto 2mm;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="title">FACTURA</div>
        <div class="title">CON DERECHO A CRÉDITO FISCAL</div>
        <div class="company-name">${factura.razonSocialEmisor}</div>
        <div class="branch-info">
          
          ${factura.nombreSucursal}<br>
          No. Punto de Venta ${factura.codigoSucursal}<br>
          ${factura.direccion}<br>
          Tel. ${factura.telefono}<br>
          ${factura.municipio}
        </div>
      </div>

      <div class="separator"></div>

      <div class="section-center">
        <div class="label">NIT</div>
        <div class="value">${factura.nitEmisor}</div>
        <div class="label" style="margin-top: 6px;">FACTURA N°</div>
        <div class="value-large">${factura.numeroFactura}</div>
      </div>

      <div class="cuf-section">
        <div class="cuf-label">CÓD. AUTORIZACIÓN</div>
        <div class="cuf-value">${factura.cuf}</div>
      </div>

      <div class="separator"></div>

      <div class="cliente-section">
        <div class="info-row">
          <span class="label">NOMBRE/RAZÓN SOCIAL:</span> <span class="value">${factura.nombreRazonSocial}</span>
        </div>
        <div class="info-row">
          <span class="label">NIT/CI/CEX:</span> <span class="value">${factura.numeroDocumento}${factura.complemento ? '-' + factura.complemento : ''}</span>
        </div>
        <div class="info-row">
          <span class="label">COD. CLIENTE:</span> <span class="value">${factura.codigoCliente}</span>
        </div>
        <div class="info-row">
          <span class="label">FECHA DE EMISIÓN:</span> <span class="value">${fechaEmision} ${horaEmision}</span>
        </div>
      </div>

      <div class="detalle-section">
        <div class="detalle-title">DETALLE</div>
        ${detallesHTML}
      </div>

      <div class="totales">
        <div class="total-row"><span class="total-label">SUBTOTAL Bs</span><span class="total-value">${totales.subtotal.toFixed(2)}</span></div>
        <div class="total-row"><span class="total-label">DESCUENTO Bs</span><span class="total-value">${totales.descuento.toFixed(2)}</span></div>
        <div class="total-row"><span class="total-label">TOTAL Bs</span><span class="total-value">${totales.total.toFixed(2)}</span></div>
        <div class="total-row"><span class="total-label">(-) MONTO GIFT CARD Bs</span><span class="total-value">${totales.giftCard.toFixed(2)}</span></div>
        <div class="total-row bold"><span class="total-label">MONTO A PAGAR Bs</span><span class="total-value">${totales.montoAPagar.toFixed(2)}</span></div>
        <div class="total-row bold"><span class="total-label">IMPORTE BASE CRÉDITO FISCAL Bs</span><span class="total-value">${totales.baseIva.toFixed(2)}</span></div>
      </div>

      <div class="monto-letras">
        Son: ${montoEnLetras} Bolivianos
      </div>

      ${cobroHTML}

      <div class="leyenda-section">
        <div class="leyenda-title">
          ESTA FACTURA CONTRIBUYE AL DESARROLLO DEL PAÍS,<br>
          EL USO ILÍCITO SERÁ SANCIONADO PENALMENTE DE<br>
          ACUERDO A LEY
        </div>

        <div class="leyenda-text">
          ${factura.leyenda}
        </div>

        <div class="leyenda-documento">
          "${factura.codigoEmision === 1 ? 'Este documento es la Representación Gráfica de un Documento Fiscal Digital emitido en una modalidad de facturación en línea' : 'Este documento es la Representación Gráfica de un Documento Fiscal Digital emitido en una modalidad de facturación fuera de línea'}"
        </div>
      </div>

      <div class="qr-container">
        <img src="${qrUrl}" alt="QR Code" />
      </div>

      <div class="print-footer">
        <div class="print-footer-line"></div>
        .
      </div>

    </body>
    </html>
  `
}

export const printInvoice = (factura: Factura, order?: Order | null): void => {
  // Decimales del back como numeros, detalles incluidos (ver normalizeFactura)
  const html = generateInvoiceHTML(normalizeFactura(factura), order)

  const width = 1200
  const height = 700
  const left = window.screenX + 100
  const top = window.screenY + 50

  const printWindow = window.open(
    '',
    '_blank',
    `width=${width},height=${height},left=${left},top=${top},scrollbars=yes`
  )

  if (!printWindow) {
    console.error('Could not open print window')

    return
  }

  printWindow.document.write(html)
  printWindow.document.close()

  printWindow.addEventListener('afterprint', () => printWindow.close())

  const print = () => {
    printWindow.focus()
    printWindow.print()
  }

  if (printWindow.document.readyState === 'complete') {
    setTimeout(print, 300)
  } else {
    printWindow.addEventListener('load', () => setTimeout(print, 300))
  }
}

export const openInvoicePreview = (factura: Factura, order?: Order | null): void => {
  // Decimales del back como numeros, detalles incluidos (ver normalizeFactura)
  const html = generateInvoiceHTML(normalizeFactura(factura), order)

  const width = 1200
  const height = 700
  const left = window.screenX + 100
  const top = window.screenY + 50

  const previewWindow = window.open(
    '',
    '_blank',
    `width=${width},height=${height},left=${left},top=${top},scrollbars=yes`
  )

  if (!previewWindow) {
    console.error('Could not open preview window')

    return
  }

  previewWindow.document.write(html)
  previewWindow.document.close()
}

export default printInvoice
