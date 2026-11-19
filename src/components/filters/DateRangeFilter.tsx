'use client'

// Rango de fechas para los listados de traslados (Envíos y el historial de
// reposiciones). Compartido para que las dos pantallas se vean y se comporten
// igual.
//
// ⚠️ `from`/`to` existen en el Swagger de `GET /api/branch-transfers` pero NO
// están documentados en los md: no está dicho sobre qué fecha filtran (creación
// o despacho) ni si el `to` incluye ese día. Si el back lo aclara, el único
// lugar a tocar es el texto de ayuda de abajo.
//
// Las fechas vacías NO se mandan: el back las ignora, pero mandar parámetros
// vacíos ya nos dio problemas antes con `branchId`.

import Box from '@mui/material/Box'
import Button from '@mui/material/Button'

import CustomTextField from '@core/components/mui/TextField'

export type DateRange = { from: string; to: string }

export const emptyRange: DateRange = { from: '', to: '' }

// Lo que se le suma a los params del listado. Se omite lo que esté vacío
export const rangeParams = (range: DateRange) => ({
  ...(range.from ? { from: range.from } : {}),
  ...(range.to ? { to: range.to } : {})
})

export const hasRange = (range: DateRange) => !!range.from || !!range.to

// Al revés no trae nada: se marca en rojo para que no parezca que no hay datos
export const isInvertedRange = (range: DateRange) => !!range.from && !!range.to && range.from > range.to

type Props = {
  value: DateRange
  onChange: (range: DateRange) => void
  disabled?: boolean
}

const DateRangeFilter = ({ value, onChange, disabled }: Props) => {
  const invertido = isInvertedRange(value)

  return (
    <Box className='flex flex-wrap items-center gap-2'>
      <CustomTextField
        type='date'
        label='Desde'
        value={value.from}
        disabled={disabled}
        error={invertido}
        onChange={e => onChange({ ...value, from: e.target.value })}
        InputLabelProps={{ shrink: true }}
        className='max-sm:is-full sm:is-[150px]'
      />

      <CustomTextField
        type='date'
        label='Hasta'
        value={value.to}
        disabled={disabled}
        error={invertido}
        helperText={invertido ? 'El "desde" es posterior' : undefined}
        onChange={e => onChange({ ...value, to: e.target.value })}
        InputLabelProps={{ shrink: true }}
        className='max-sm:is-full sm:is-[150px]'
      />

      {hasRange(value) && (
        <Button size='small' color='secondary' disabled={disabled} onClick={() => onChange(emptyRange)}>
          Limpiar
        </Button>
      )}
    </Box>
  )
}

export default DateRangeFilter
