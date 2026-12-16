// El celular de una gift card (doc 18 §13).
//
// Desde el 15/12/2026 es obligatorio al venderla: la tarjeta se manda por
// WhatsApp a ese numero, asi que un digito de mas o de menos la manda a otra
// persona. Por eso se valida acá con la misma regla del backend y no se
// espera al 400.
//
// Un boliviano son 8 digitos que empiezan con 6 o 7, con o sin el 591. Otro
// pais se acepta solo con el "+" adelante: sin el no hay forma de saber que
// no es un numero local mal escrito.

const soloDigitos = (valor: string) => valor.replace(/\D/g, '')

const esBoliviano = (digitos: string) => /^[67]\d{7}$/.test(digitos)

export const telefonoValido = (valor: string): boolean => {
  const limpio = valor.trim()

  if (!limpio) return false

  const digitos = soloDigitos(limpio)

  // Con "+" es de otro pais: el backend lo toma tal cual
  if (limpio.startsWith('+') && !digitos.startsWith('591')) return digitos.length >= 8

  const sinPrefijo = digitos.startsWith('591') ? digitos.slice(3) : digitos

  return esBoliviano(sinPrefijo)
}

// Como se guarda del lado del backend: digitos, con el pais adelante
export const telefonoNormalizado = (valor: string): string => {
  const limpio = valor.trim()
  const digitos = soloDigitos(limpio)

  if (limpio.startsWith('+') && !digitos.startsWith('591')) return digitos

  return digitos.startsWith('591') ? digitos : `591${digitos}`
}

// Como se muestra: +591 7001 2345
export const telefonoParaMostrar = (valor: string | null | undefined): string => {
  if (!valor) return '—'

  const digitos = soloDigitos(valor)

  if (digitos.startsWith('591') && digitos.length === 11) {
    const local = digitos.slice(3)

    return `+591 ${local.slice(0, 4)} ${local.slice(4)}`
  }

  return `+${digitos}`
}
