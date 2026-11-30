// "linea" es jerga de factura: en la tienda se cuentan prendas y variantes (producto+color+talla)
export const prendas = (quantity: number) => `${quantity} ${quantity === 1 ? 'prenda' : 'prendas'}`

export const variantes = (count: number) => `${count} ${count === 1 ? 'variante' : 'variantes'}`

// Lo mismo sin la palabra "variante", que es jerga nuestra: "3 prendas · 2
// distintas" lo entiende cualquiera sin saber que es una variante
export const distintas = (count: number) => `${count} ${count === 1 ? 'distinta' : 'distintas'}`
