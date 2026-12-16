'use client'

// El catálogo de tipos de gift card (doc 18 §10).
//
// Un tipo decide cuánto vale la tarjeta, qué bono regala, dónde se ofrece y
// cuántas se pueden vender. Toda venta —en tienda y en la web— elige uno, así
// que lo que se apague acá desaparece del mostrador.
//
// Un tipo nunca se borra: se desactiva. Las ya vendidas guardan su monto y el
// nombre que tenía el tipo al venderse, así que renombrarlo no las toca.

import { useState } from 'react'

import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import Snackbar from '@mui/material/Snackbar'
import Switch from '@mui/material/Switch'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'

import tableStyles from '@core/styles/table.module.css'
import { useGiftCardTypes, useUpdateGiftCardType } from '@/hooks/useGiftCardTypes'
import { useUserRole } from '@/hooks/useUserRole'
import type { GiftCardType } from '@/types/api/giftCardTypes'
import GiftCardTypeDialog from './GiftCardTypeDialog'

const money = (valor: string | number | null | undefined) => `Bs ${Number(valor ?? 0).toFixed(2)}`

// Qué paga el cliente: un monto fijo, o un rango que elige él
const cuantoVale = (tipo: GiftCardType) => {
  if (tipo.fixedAmount) return money(tipo.fixedAmount)

  if (tipo.maxAmount) return `${money(tipo.minAmount)} a ${money(tipo.maxAmount)}`

  return `Desde ${money(tipo.minAmount)}`
}

// El bono no se cobra ni se factura: es lo que la tienda regala encima
const queBono = (tipo: GiftCardType) => {
  if (tipo.bonusMin && tipo.bonusMax) return `Sorpresa: ${money(tipo.bonusMin)} a ${money(tipo.bonusMax)}`

  if (tipo.bonusAmount && Number(tipo.bonusAmount) > 0) return `+${money(tipo.bonusAmount)}`

  return '—'
}

const soloElDia = (fecha: string | null) => (fecha ? new Date(`${fecha}T00:00:00`).toLocaleDateString('es-BO') : '')

// Si se vende hoy, y por qué no. Lo calcula el back: el front no compara
// fechas, solo traduce
const cuandoSeVende = (
  tipo: GiftCardType
): { label: string; color: 'success' | 'info' | 'secondary' | 'warning' } => {
  if (tipo.saleStatus === 'inactive') return { label: 'Apagado', color: 'secondary' }

  if (tipo.saleStatus === 'scheduled') return { label: `Desde el ${soloElDia(tipo.saleStartDate)}`, color: 'info' }

  if (tipo.saleStatus === 'ended') return { label: `Terminó el ${soloElDia(tipo.saleEndDate)}`, color: 'secondary' }

  if (tipo.saleEndDate) return { label: `Hasta el ${soloElDia(tipo.saleEndDate)}`, color: 'warning' }

  return { label: 'A la venta', color: 'success' }
}

const GiftCardTypesTable = () => {
  const { isAdminLike } = useUserRole()

  const { data: tipos, isLoading, isError } = useGiftCardTypes()
  const actualizar = useUpdateGiftCardType()

  const [editando, setEditando] = useState<GiftCardType | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  const showMessage = (message: string, severity: 'success' | 'error') => setSnackbar({ message, severity })

  const abrir = (tipo: GiftCardType | null) => {
    setEditando(tipo)
    setAbierto(true)
  }

  // El interruptor de la fila es el único cambio que se hace sin abrir el
  // formulario: es el que más se usa (sacar un tipo de la venta ya mismo)
  const prender = async (tipo: GiftCardType, activo: boolean) => {
    try {
      await actualizar.mutateAsync({ id: tipo.id, data: { active: activo } })
      showMessage(activo ? `"${tipo.name}" se vuelve a ofrecer` : `"${tipo.name}" ya no se ofrece`, 'success')
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo cambiar el tipo', 'error')
    }
  }

  if (isError) {
    return (
      <Card>
        <Box sx={{ p: 6 }}>
          <Alert severity='error'>No se pudieron cargar los tipos de gift card.</Alert>
        </Box>
      </Card>
    )
  }

  return (
    <>
      <Card>
        <CardHeader
          title='Tipos de gift card'
          subheader='Lo que el cliente puede elegir al comprar una gift card, en la tienda y en la web.'
          action={
            isAdminLike ? (
              <Button variant='contained' startIcon={<i className='tabler-plus' />} onClick={() => abrir(null)}>
                Nuevo tipo
              </Button>
            ) : null
          }
        />

        <Divider />

        {isLoading ? (
          <Box sx={{ p: 10, textAlign: 'center' }}>
            <CircularProgress />
          </Box>
        ) : !tipos?.length ? (
          <Box sx={{ p: 6 }}>
            <Alert severity='info'>
              Todavía no hay ningún tipo. <strong>Sin al menos uno activo no se pueden vender gift cards</strong>, ni
              en la tienda ni en la web.
            </Alert>
          </Box>
        ) : (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Cuánto vale</th>
                  <th>Bono</th>
                  <th>Vendidas</th>
                  <th>Dónde</th>
                  <th>Cuándo</th>
                  <th>Activo</th>
                  {isAdminLike && <th></th>}
                </tr>
              </thead>
              <tbody>
                {tipos.map(tipo => (
                  <tr key={tipo.id} style={tipo.active ? undefined : { opacity: 0.6 }}>
                    <td>
                      <Box className='flex items-center gap-3'>
                        {tipo.coverImageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={tipo.coverImageUrl}
                            alt={tipo.name}
                            style={{ width: 64, height: 24, objectFit: 'cover', borderRadius: 4 }}
                          />
                        )}
                        <Box>
                          <Typography variant='body2' className='font-medium'>
                            {tipo.name}
                          </Typography>
                          {tipo.description && (
                            <Typography variant='caption' color='text.secondary'>
                              {tipo.description}
                            </Typography>
                          )}
                        </Box>
                      </Box>
                    </td>

                    <td>
                      <Typography variant='body2'>{cuantoVale(tipo)}</Typography>
                      {!tipo.fixedAmount && (
                        <Typography variant='caption' color='text.secondary'>
                          lo elige el cliente
                        </Typography>
                      )}
                    </td>

                    <td>
                      <Typography variant='body2'>{queBono(tipo)}</Typography>
                    </td>

                    <td>
                      <Typography variant='body2'>
                        {tipo.sold}
                        {tipo.stockLimit ? ` de ${tipo.stockLimit}` : ''}
                      </Typography>
                      {tipo.soldOut && <Chip label='Agotado' size='small' color='error' variant='tonal' />}
                    </td>

                    <td>
                      <Box className='flex flex-wrap gap-1'>
                        {tipo.availableInStore && <Chip label='Tienda' size='small' variant='tonal' />}
                        {tipo.availableOnline && <Chip label='Web' size='small' variant='tonal' color='info' />}
                      </Box>
                    </td>

                    {/* Una temporada empieza y termina sola: sin esta columna,
                        un tipo "activo" podría no estar vendiéndose y nadie
                        entendería por qué */}
                    <td>
                      {(() => {
                        const cuando = cuandoSeVende(tipo)

                        return <Chip label={cuando.label} size='small' variant='tonal' color={cuando.color} />
                      })()}
                    </td>

                    <td>
                      {isAdminLike ? (
                        <Switch
                          checked={tipo.active}
                          disabled={actualizar.isPending}
                          onChange={e => prender(tipo, e.target.checked)}
                        />
                      ) : (
                        <Chip
                          label={tipo.active ? 'Sí' : 'No'}
                          size='small'
                          variant='tonal'
                          color={tipo.active ? 'success' : 'secondary'}
                        />
                      )}
                    </td>

                    {isAdminLike && (
                      <td>
                        <Tooltip title='Editar'>
                          <IconButton size='small' onClick={() => abrir(tipo)}>
                            <i className='tabler-edit' />
                          </IconButton>
                        </Tooltip>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <GiftCardTypeDialog
        tipo={editando}
        open={abierto}
        onClose={() => setAbierto(false)}
        showMessage={showMessage}
      />

      <Snackbar
        open={!!snackbar}
        autoHideDuration={4000}
        onClose={() => setSnackbar(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar?.severity} onClose={() => setSnackbar(null)} variant='filled'>
          {snackbar?.message}
        </Alert>
      </Snackbar>
    </>
  )
}

export default GiftCardTypesTable
