// Los tipos de documento de identidad del SIN, fijos.
//
// Antes se pedían al SIAT en cada pantalla que factura
// (`sincronizarParametricaTipoDocumentoIdentidad`): una llamada por pantalla,
// con su espera, para una lista de cinco filas que no cambia. Si algún día el
// SIN agrega uno, se agrega acá.
//
// El orden es el que conviene al mostrador: CI primero, que es el 99% de los
// casos, y "Otro documento" al final.

import type { TipoDocumentoIdentidad } from '@/types/api/sales'

export const TIPOS_DOCUMENTO_IDENTIDAD: TipoDocumentoIdentidad[] = [
  { codigoClasificador: 1, descripcion: 'CI - CÉDULA DE IDENTIDAD' },
  { codigoClasificador: 2, descripcion: 'CEX - CÉDULA DE IDENTIDAD DE EXTRANJERO' },
  { codigoClasificador: 5, descripcion: 'NIT - NÚMERO DE IDENTIFICACIÓN TRIBUTARIA' },
  { codigoClasificador: 3, descripcion: 'PAS - PASAPORTE' },
  { codigoClasificador: 4, descripcion: 'OD - OTRO DOCUMENTO DE IDENTIDAD' }
]

// Los dos códigos que el resto del código mira por su cuenta: el documento de
// un NIT y el de un CI solo aceptan números, y el NIT además se verifica
// contra el SIN antes de facturar
export const CODIGO_CI = 1
export const CODIGO_NIT = 5

// La sigla, que es con lo que se habla ("el CI", "el NIT"): la descripción
// completa no entra en un placeholder
export const siglaDelDocumento = (codigo: number): string => {
  const tipo = TIPOS_DOCUMENTO_IDENTIDAD.find(t => t.codigoClasificador === codigo)

  if (!tipo) return 'documento'

  return tipo.descripcion.match(/^(\w+)/)?.[1] || 'documento'
}
