'use client'

// "¿Qué muestra cada cosa?" — la ayuda de Envíos y pedidos.
//
// Existe porque la pantalla junta cinco clases de movimiento y tres filtros
// distintos, y quien entra por primera vez no tiene cómo adivinar qué le trae
// cada uno. El texto es el mismo que hace falta explicarle a una persona
// nueva, así que vive acá y no en la cabeza de quien la capacitó.
//
// Cambia según el rol: el cajero y la central hacen cosas distintas con las
// mismas filas, y lo que necesitan leer es distinto.
//
// Va ancho y en dos columnas: son cuatro bloques, y en una columna angosta hay
// que scrollear tanto que nadie llega al final.

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'

type Color = 'primary' | 'secondary' | 'error' | 'warning' | 'info' | 'success'

type Props = {
  open: boolean
  onClose: () => void
  isAdminLike: boolean
}

// `color` pinta la etiqueta del nombre: en los tipos es EL MISMO color que el
// chip de la tabla, para que la ayuda y la pantalla se lean juntas
type Entrada = { nombre: string; texto: string; color?: Color }

const Bloque = ({
  titulo,
  icono,
  color,
  entradas
}: {
  titulo: string
  icono: string
  color: Color
  entradas: Entrada[]
}) => (
  <Box sx={{ mb: 6 }}>
    <Box className='flex items-center gap-2' sx={{ mb: 3, pb: 1, borderBottom: 2, borderColor: `${color}.main` }}>
      <Box sx={{ color: `${color}.main`, display: 'flex' }}>
        <i className={icono} />
      </Box>
      <Typography variant='subtitle2' sx={{ color: `${color}.main`, fontWeight: 600 }}>
        {titulo}
      </Typography>
    </Box>

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4 }}>
      {entradas.map(entrada => (
        <Box key={entrada.nombre}>
          <Chip
            label={entrada.nombre}
            size='small'
            color={entrada.color || color}
            variant={entrada.color ? 'filled' : 'tonal'}
            sx={{ mb: 1, fontWeight: 500 }}
          />
          <Typography variant='body2' color='text.secondary'>
            {entrada.texto}
          </Typography>
        </Box>
      ))}
    </Box>
  </Box>
)

const CHIPS_TIENDA: Entrada[] = [
  { nombre: 'Todos', texto: 'Todo lo que entra o sale de su sucursal, sin importar en qué punto esté.' },
  {
    nombre: 'Enviar',
    texto:
      'Otra sucursal le pidió una prenda y usted todavía no la mandó. Ojo: esa prenda ya salió de su stock cuando se hizo el pedido, así que mientras no la despache queda inmovilizada y hay un cliente esperándola.'
  },
  {
    nombre: 'Recibir',
    texto:
      'Mercadería que viene en camino hacia su sucursal: reposiciones de la bodega central y pedidos que le pidió a otra sucursal. Hasta que la reciba no figura en su stock y no se puede vender.'
  },
  {
    nombre: 'Entregar al cliente',
    texto:
      'Pedidos de clientes que ya llegaron y están apartados esperando que la persona venga a buscarlos. Se entregan vendiendo en el POS y enlazando el pedido, para descontar lo que ya pagó.'
  },
  {
    nombre: 'Devolver dinero',
    texto:
      'Pedidos cobrados que no se pudieron cumplir: hay plata del cliente por devolver. Sale de su caja, que tiene que estar abierta.'
  },
  {
    nombre: 'Esperando pago',
    texto:
      'Pedidos de cliente que se están cobrando por QR y el banco todavía no confirmó. Dura minutos y se resuelve solo; si el QR vence, la prenda deja de estar apartada y hay que generar otro o anular el pedido.'
  }
]

const CHIPS_CENTRAL: Entrada[] = [
  { nombre: 'Todos', texto: 'Todos los movimientos de todas las sucursales, o de la que esté elegida arriba.' },
  {
    nombre: 'Atender avisos',
    texto:
      'Sucursales que avisaron que les falta mercadería y todavía nadie decidió cuánto mandarles. Al atender, usted elige las cantidades y sale como reposición; si pone todo en cero, queda rechazado.'
  },
  {
    nombre: 'Revisar faltantes',
    texto:
      'Llegó menos de lo que se envió y nadie resolvió qué pasó con la diferencia. Hay que marcar si se perdió o si apareció, y dónde.'
  },
  {
    nombre: 'Recibir devoluciones',
    texto: 'Mercadería que las sucursales devolvieron y viene en camino a la bodega. Hay que contarla al recibirla.'
  }
]

// Los mismos colores que los chips de la tabla
const TIPOS: Entrada[] = [
  {
    nombre: 'Pedido de cliente',
    color: 'info',
    texto:
      'Una sucursal le pidió una prenda a otra para una persona que la está esperando. Se cobra completa al encargarla. No tiene nada que ver con las ventas por la web.'
  },
  {
    nombre: 'Pedido para la sucursal',
    color: 'success',
    texto: 'Una sucursal le pidió mercadería a otra para venderla ella. Sin cliente y sin cobro.'
  },
  {
    nombre: 'Reposición',
    color: 'primary',
    texto: 'Todo lo que la bodega central le manda a una sucursal, lo haya decidido ella o lo haya pedido la sucursal.'
  },
  {
    nombre: 'Aviso de reposición',
    color: 'warning',
    texto: 'Una reposición que todavía espera: la sucursal avisó y la central no decidió cuánto mandar.'
  },
  { nombre: 'Devolución', color: 'error', texto: 'Mercadería que una sucursal devuelve a la bodega central.' }
]

const estados = (isAdminLike: boolean): Entrada[] => [
  {
    nombre: 'Esperando el pago del cliente',
    texto: isAdminLike
      ? 'Pedidos de las sucursales que se cobran por QR y el banco todavía no confirmó.'
      : 'Sus pedidos cobrados por QR, sin confirmación del banco. Dura minutos; si el QR vence, la prenda deja de estar apartada y hay que generar otro o anular.'
  },
  {
    nombre: 'Pendiente de envío',
    texto: isAdminLike
      ? 'La mercadería sigue en su origen: avisos que usted no atendió todavía, y pedidos que la sucursal de origen no despachó.'
      : 'La mercadería sigue en su origen: lo que otras sucursales le pidieron y usted no mandó, y los avisos que le hizo a la central.'
  },
  {
    nombre: 'En camino',
    texto: 'Ya salió y nadie lo recibió todavía. En este momento la mercadería no figura en el stock de nadie.'
  },
  {
    nombre: 'Ya llegó',
    texto:
      'Se recibió y entró al stock. Acá también están los pedidos que esperan al cliente y los que llegaron incompletos.'
  },
  {
    nombre: 'No se pudo enviar',
    texto: isAdminLike
      ? 'No había stock en el origen, o usted rechazó el aviso mandando todo en cero.'
      : 'La otra sucursal no tenía la prenda, o la central rechazó su aviso. Si el cliente había pagado, queda plata por devolverle.'
  },
  { nombre: 'Se perdió en el camino', texto: 'Salió y nunca llegó. No volvió a ningún lado: se dio por pérdida.' },
  { nombre: 'Anulado', texto: 'Se dio marcha atrás. Si ya estaba en camino, la mercadería volvió a donde salió.' }
]

const direccion = (isAdminLike: boolean): Entrada[] => [
  {
    nombre: 'Entrantes',
    texto: isAdminLike
      ? 'Lo que llega a la sucursal elegida arriba: reposiciones de la bodega y pedidos que le hizo a otras sucursales.'
      : 'Lo que viene hacia su sucursal: reposiciones de la bodega y lo que le pidió a otras sucursales.'
  },
  {
    nombre: 'Salientes',
    texto: isAdminLike
      ? 'Lo que sale de la sucursal elegida: pedidos que otras sucursales le hicieron y devoluciones que mandó a la bodega.'
      : 'Lo que sale de su sucursal: pedidos que otras sucursales le hicieron y las devoluciones que mandó a la bodega.'
  },
  {
    nombre: 'Buscar por número',
    texto: 'Busca ese número exacto y deja de lado todos los demás filtros, en cualquier estado.'
  },
  {
    nombre: 'La columna Estado',
    texto:
      'No es lo mismo que el filtro: el filtro dice en qué punto del camino está la mercadería, y la columna qué falta hacer, que cambia según quién mira.'
  }
]

const TransfersHelpDialog = ({ open, onClose, isAdminLike }: Props) => (
  <Dialog open={open} onClose={onClose} maxWidth='md' fullWidth>
    <DialogTitle>¿Qué muestra cada cosa?</DialogTitle>

    <DialogContent>
      <Alert severity='info' sx={{ mb: 6 }}>
        Esta pantalla es <strong>mercadería moviéndose entre la bodega y las sucursales</strong>. Las ventas por la
        web y las de mostrador están en <strong>Ventas</strong>.
      </Alert>

      <Bloque
        titulo='PRINCIPAL — LO QUE ESPERA UNA ACCIÓN SUYA'
        icono='tabler-checklist'
        color='primary'
        entradas={isAdminLike ? CHIPS_CENTRAL : CHIPS_TIENDA}
      />

      <Bloque titulo='¿QUÉ ES? — LA CLASE DE MOVIMIENTO' icono='tabler-tag' color='info' entradas={TIPOS} />

      <Bloque
        titulo='ESTADO — EN QUÉ PUNTO DEL CAMINO ESTÁ'
        icono='tabler-progress-check'
        color='warning'
        entradas={estados(isAdminLike)}
      />

      <Bloque
        titulo='DIRECCIÓN Y BÚSQUEDA'
        icono='tabler-arrows-exchange'
        color='success'
        entradas={direccion(isAdminLike)}
      />

      {isAdminLike && (
        <Typography variant='body2' color='text.secondary'>
          La dirección solo aparece cuando hay una sucursal elegida en la barra de arriba: sin eso, “lo que entra” no
          significa nada. Y con una sucursal elegida, el número del menú sigue contando todas.
        </Typography>
      )}
    </DialogContent>

    <DialogActions>
      <Button variant='contained' onClick={onClose}>
        Entendido
      </Button>
    </DialogActions>
  </Dialog>
)

export default TransfersHelpDialog
