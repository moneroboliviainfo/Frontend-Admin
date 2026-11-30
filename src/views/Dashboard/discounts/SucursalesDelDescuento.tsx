'use client'

// En qué sucursales vale un descuento, y en qué canal de cada una.
//
// Son DOS listas independientes (`inStoreBranchIds` y `onlineBranchIds`): una
// sucursal puede tener el descuento solo en el mostrador, solo en su web, en
// los dos o en ninguno. Por eso es una tabla de dos casillas por sucursal y no
// un selector múltiple con un "canal" aparte.
//
// Antes acá había dos checkboxes sueltos ("en tienda online" / "en tienda
// física") que aplicaban solo a la sucursal del selector de la navbar: había
// que crear el descuento y después ir a "Gestionar descuentos" a tildar las
// demás una por una.

import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'

import type { BranchListItem } from '@/types/api/auth'

type Props = {
  branches: BranchListItem[]
  inStore: number[]
  online: number[]
  onChange: (inStore: number[], online: number[]) => void
}

const alternar = (lista: number[], id: number) =>
  lista.includes(id) ? lista.filter(otro => otro !== id) : [...lista, id]

const SucursalesDelDescuento = ({ branches, inStore, online, onChange }: Props) => {
  const todasEnTienda = branches.length > 0 && branches.every(branch => inStore.includes(branch.id))
  const todasEnWeb = branches.length > 0 && branches.every(branch => online.includes(branch.id))

  const todos = branches.map(branch => branch.id)

  if (branches.length === 0) {
    return <Alert severity='warning'>No hay sucursales donde aplicar el descuento.</Alert>
  }

  return (
    <Box>
      <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 1 }}>
        DÓNDE APLICA
      </Typography>

      <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
        <Box
          className='flex items-center'
          sx={{ px: 2, py: 1, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider' }}
        >
          <Typography variant='caption' sx={{ flex: 1 }}>
            Sucursal
          </Typography>
          <Typography variant='caption' sx={{ width: 90, textAlign: 'center' }}>
            Mostrador
          </Typography>
          <Typography variant='caption' sx={{ width: 90, textAlign: 'center' }}>
            Su web
          </Typography>
        </Box>

        {branches.map(branch => (
          <Box
            key={branch.id}
            className='flex items-center'
            sx={{ px: 2, borderBottom: 1, borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } }}
          >
            <Typography variant='body2' sx={{ flex: 1 }} noWrap>
              {branch.name}
            </Typography>
            <Box sx={{ width: 90, textAlign: 'center' }}>
              <Checkbox
                size='small'
                checked={inStore.includes(branch.id)}
                onChange={() => onChange(alternar(inStore, branch.id), online)}
              />
            </Box>
            <Box sx={{ width: 90, textAlign: 'center' }}>
              <Checkbox
                size='small'
                checked={online.includes(branch.id)}
                onChange={() => onChange(inStore, alternar(online, branch.id))}
              />
            </Box>
          </Box>
        ))}
      </Box>

      <Box className='flex flex-wrap items-center gap-2' sx={{ mt: 1 }}>
        <Button size='small' onClick={() => onChange(todasEnTienda ? [] : todos, online)}>
          {todasEnTienda ? 'Ningún mostrador' : 'Todos los mostradores'}
        </Button>
        <Button size='small' onClick={() => onChange(inStore, todasEnWeb ? [] : todos)}>
          {todasEnWeb ? 'Ninguna web' : 'Todas las webs'}
        </Button>
      </Box>

      {/* Sin ninguna tildada el descuento se crea igual pero no se aplica en
          ningún lado: conviene decirlo antes y no después */}
      {inStore.length === 0 && online.length === 0 && (
        <Alert severity='warning' sx={{ mt: 2 }}>
          Sin ninguna marcada, el descuento queda creado pero <strong>no se aplica en ninguna parte</strong>.
        </Alert>
      )}
    </Box>
  )
}

export default SucursalesDelDescuento
