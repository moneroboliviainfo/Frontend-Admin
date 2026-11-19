'use client'

// Buscador por numero de traslado para los listados de `GET /api/branch-transfers`.
//
// El back acepta `search` con el numero EXACTO ("33" o "#33"); cualquier otro
// texto devuelve la lista vacia. Por eso aca solo se dejan escribir digitos (se
// acepta el "#" al pegar) y no se manda nada mientras el campo este vacio.
//
// Mientras hay busqueda, cada tabla deja de mandar sus filtros propios (estado,
// fechas, switches): si no, buscar el #33 parado en "En camino" no lo encuentra
// cuando ya fue recibido. Se mantiene solo el alcance de la tabla (tipo,
// direccion), que es lo que define que traslados le corresponden.

import { useEffect, useState } from 'react'

import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'

import CustomTextField from '@core/components/mui/TextField'

// Lo que se le suma a los params del listado. Vacio = no se manda
export const transferSearchParams = (search: string) => (search ? { search } : {})

const onlyDigits = (value: string) => value.replace(/^\s*#/, '').replace(/\D/g, '')

type Props = {

  // Numero ya confirmado (sin "#"), el que se manda al back
  value: string
  onChange: (search: string) => void
  placeholder?: string
}

const TransferSearchField = ({ value, onChange, placeholder = 'Buscar N° (ej. 33)' }: Props) => {
  const [text, setText] = useState(value)

  // Si la tabla lo limpia desde afuera, el campo tambien
  useEffect(() => setText(value), [value])

  // Espera a que se deje de escribir para no pedir una pagina por tecla
  useEffect(() => {
    const normalized = onlyDigits(text)

    if (normalized === value) return

    const timer = setTimeout(() => onChange(normalized), 400)

    return () => clearTimeout(timer)

    // onChange cambia de identidad en cada render de la tabla
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, value])

  return (
    <CustomTextField
      value={text}
      placeholder={placeholder}
      onChange={e => setText(e.target.value.startsWith('#') ? `#${onlyDigits(e.target.value)}` : onlyDigits(e.target.value))}
      onKeyDown={e => {
        if (e.key === 'Enter') onChange(onlyDigits(text))
      }}
      inputProps={{ inputMode: 'numeric', 'aria-label': 'Buscar por número de traslado' }}
      className='max-sm:is-full sm:is-[190px]'
      InputProps={{
        startAdornment: (
          <InputAdornment position='start'>
            <i className='tabler-search' />
          </InputAdornment>
        ),
        endAdornment: text ? (
          <InputAdornment position='end'>
            <IconButton
              size='small'
              aria-label='Limpiar búsqueda'
              onClick={() => {
                setText('')
                onChange('')
              }}
            >
              <i className='tabler-x' />
            </IconButton>
          </InputAdornment>
        ) : undefined
      }}
    />
  )
}

export default TransferSearchField
