'use client'

// Las dos pantallas de administración de gift cards, metidas en la misma
// pantalla donde se las ve y se las vende.
//
// Antes vivían lejos: los tipos en su propia entrada del menú y la
// configuración dentro de "Configuraciones", entre cosas que no tienen nada
// que ver. Quien administra gift cards está siempre en el listado, así que es
// ahí donde tienen que estar.
//
// Las dos son solo de ADMIN y SUPERVISOR: el backend responde 403 al resto,
// así que los botones ni se les muestran.

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'

import GiftCardTypesTable from '@/views/Dashboard/gift-card-types/GiftCardTypesTable'
import GiftCardSettings from '@/views/Dashboard/settings/GiftCardSettings'

type Props = {
  open: boolean
  onClose: () => void
  showMessage: (mensaje: string, severidad: 'success' | 'error') => void
}

// El catálogo: qué puede elegir el cliente al comprar una gift card
export const GiftCardTypesDialog = ({ open, onClose }: Omit<Props, 'showMessage'>) => (
  <Dialog open={open} onClose={onClose} maxWidth='md' fullWidth>
    <DialogTitle className='flex items-center justify-between'>
      <span>Tipos de gift card</span>
      <IconButton size='small' onClick={onClose}>
        <i className='tabler-x' />
      </IconButton>
    </DialogTitle>

    {/* La tabla trae su propia Card, su formulario y sus avisos: acá solo se
        la envuelve, sin duplicar nada */}
    <DialogContent sx={{ p: 0 }}>
      <Box sx={{ p: 2 }}>
        <GiftCardTypesTable />
      </Box>
    </DialogContent>

    <DialogActions>
      <Button variant='contained' onClick={onClose}>
        Cerrar
      </Button>
    </DialogActions>
  </Dialog>
)

// La configuración: si se venden, cuánto duran y con qué códigos se facturan
export const GiftCardSettingsDialog = ({ open, onClose, showMessage }: Props) => (
  <Dialog open={open} onClose={onClose} maxWidth='sm' fullWidth>
    <DialogTitle className='flex items-center justify-between'>
      <span>Configuración de gift cards</span>
      <IconButton size='small' onClick={onClose}>
        <i className='tabler-x' />
      </IconButton>
    </DialogTitle>

    <DialogContent sx={{ p: 0 }}>
      <Box sx={{ p: 2 }}>
        <GiftCardSettings showMessage={showMessage} />
      </Box>
    </DialogContent>

    <DialogActions>
      <Button variant='contained' onClick={onClose}>
        Cerrar
      </Button>
    </DialogActions>
  </Dialog>
)
