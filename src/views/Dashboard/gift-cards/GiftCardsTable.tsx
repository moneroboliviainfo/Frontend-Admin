'use client'

// Las gift cards: venderlas, buscarlas y resolver lo que pase con ellas.
//
// Una gift card es plata ya cobrada que anda suelta en un papel, así que lo
// que más se hace acá es buscar una concreta: por eso el buscador por código
// está arriba de todo y no entre los filtros.
//
// Hay dos búsquedas distintas, y conviene no confundirlas:
//   por CÓDIGO COMPLETO -> `lookup`, busca en todas las sucursales y abre la
//                          que encuentra. Es lo que se usa en el mostrador,
//                          con la tarjeta en la mano
//   por número o últimos 4 -> el filtro `search` del listado
//
// Vender es de MANAGER/CASHIER (sale de su caja); el admin mira y anula.

import { useState } from 'react'

import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import MenuItem from '@mui/material/MenuItem'
import TablePagination from '@mui/material/TablePagination'
import Skeleton from '@mui/material/Skeleton'
import Alert from '@mui/material/Alert'
import Snackbar from '@mui/material/Snackbar'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import CircularProgress from '@mui/material/CircularProgress'

import CustomTextField from '@core/components/mui/TextField'
import tableStyles from '@core/styles/table.module.css'
import { useBranchContext } from '@/contexts/BranchContext'
import { useDeclareBranchScope } from '@/contexts/BranchScopeContext'
import { useAppSettings } from '@/hooks/useAppSettings'
import { useCancelGiftCard, useGiftCardLookup, useGiftCards } from '@/hooks/useGiftCards'
import { useGiftCardTypes } from '@/hooks/useGiftCardTypes'
import { useUserRole } from '@/hooks/useUserRole'
import type { GiftCard, GiftCardStatusFilter } from '@/types/api/giftCards'
import GiftCardDetailsModal, { estadoDeLaGiftCard } from './GiftCardDetailsModal'
import SellGiftCardDialog from './SellGiftCardDialog'
import VoidGiftCardDialog from './VoidGiftCardDialog'
import FixGiftCardContactDialog, { type CampoDeContacto } from './FixGiftCardContactDialog'
import { GiftCardSettingsDialog, GiftCardTypesDialog } from './GiftCardAdminDialogs'
import WhatsappGiftCardButton from './WhatsappGiftCardButton'
import ExportGiftCardsDialog from './ExportGiftCardsDialog'

const money = (valor: string | number | null | undefined) => `Bs ${Number(valor ?? 0).toFixed(2)}`

const formatDate = (valor: string | null | undefined) => (valor ? new Date(valor).toLocaleDateString('es-BO') : '—')

// "Todas" no trae las que vencieron sin pagarse (compras fallidas): el back
// solo las lista pidiéndolas con `payment_expired` (doc 18 §2.4)
const ESTADOS: [GiftCardStatusFilter | 'all', string][] = [
  ['all', 'Todas'],
  ['active', 'Activas'],
  ['pending_payment', 'Esperando el pago'],
  ['voided', 'Anuladas'],
  ['cancelled', 'Descartadas'],
  ['payment_expired', 'Vencidas sin pagar']
]

const GiftCardsTable = () => {
  const { isAdminLike, isManager, isCashier } = useUserRole()
  const { selectedBranchId } = useBranchContext()
  const { data: settings } = useAppSettings()

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [estado, setEstado] = useState<GiftCardStatusFilter | 'all'>('all')
  const [canal, setCanal] = useState<'all' | 'in_store' | 'online'>('all')
  const [typeId, setTypeId] = useState<number | 'all'>('all')
  const [busqueda, setBusqueda] = useState('')

  const [codigo, setCodigo] = useState('')
  const [detalle, setDetalle] = useState<GiftCard | null>(null)
  const [corrigiendo, setCorrigiendo] = useState<{ giftCard: GiftCard; campo: CampoDeContacto } | null>(null)
  const [aAnular, setAAnular] = useState<GiftCard | null>(null)
  const [vendiendo, setVendiendo] = useState(false)
  const [exportandoExcel, setExportando] = useState(false)

  // Administrar desde acá mismo: el catálogo de tipos y la configuración
  const [viendoTipos, setViendoTipos] = useState(false)
  const [configurando, setConfigurando] = useState(false)
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null)

  const { data: tipos } = useGiftCardTypes()

  const buscarPorCodigo = useGiftCardLookup()
  const descartar = useCancelGiftCard()

  // MANAGER/CASHIER ven las de su sucursal y su `branchId` se ignora
  const branchId = isAdminLike ? (selectedBranchId ?? undefined) : undefined

  useDeclareBranchScope(isAdminLike)

  const { data, isLoading, isError } = useGiftCards({
    page,
    limit: pageSize,
    ...(busqueda ? { search: busqueda } : {}),
    ...(estado !== 'all' ? { status: estado } : {}),
    ...(canal !== 'all' ? { channel: canal } : {}),
    ...(typeId !== 'all' ? { typeId } : {}),
    ...(branchId ? { branchId } : {})
  })

  const giftCards = data?.data || []
  const total = data?.meta?.total || 0

  const showMessage = (message: string, severity: 'success' | 'error') => setSnackbar({ message, severity })

  const abrirPorCodigo = async () => {
    if (!codigo.trim()) return

    try {
      const encontrada = await buscarPorCodigo.mutateAsync(codigo.trim())

      setDetalle(encontrada)
      setCodigo('')
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se encontró esa gift card', 'error')
    }
  }

  const descartarla = async (giftCard: GiftCard) => {
    try {
      await descartar.mutateAsync(giftCard.id)
      showMessage('Gift card descartada', 'success')
      setDetalle(null)
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo descartar', 'error')
    }
  }

  return (
    <>
      <Card>
        <CardHeader
          title='Gift cards'
          subheader='Tarjetas prepagadas: se venden acá y se usan como parte del pago de una venta.'
          action={
            <Box className='flex items-center gap-2'>
              {/* Administrar el catálogo y la configuración es de A/S: el
                  backend le responde 403 al resto */}
              {isAdminLike && (
                <>
                  <Button
                    variant='outlined'
                    startIcon={<i className='tabler-cards' />}
                    onClick={() => setViendoTipos(true)}
                  >
                    Tipos de gift card
                  </Button>

                  <Tooltip title='Configuración de gift cards'>
                    <IconButton onClick={() => setConfigurando(true)}>
                      <i className='tabler-settings' />
                    </IconButton>
                  </Tooltip>
                </>
              )}

              {(isManager || isCashier) && (
                <Button
                  variant='contained'
                  startIcon={<i className='tabler-gift' />}
                  onClick={() => setVendiendo(true)}
                >
                  Vender gift card
                </Button>
              )}
            </Box>
          }
        />

        {/* La venta apagada es lo primero que hay que saber: si no, el cajero
            toca "Vender" y se come un error */}
        {settings && !settings.giftCardsEnabled && (
          <Box sx={{ px: 6, pb: 3 }}>
            <Alert severity='info'>
              La venta de gift cards está <strong>apagada</strong>. Las que ya están pagadas se siguen usando; para
              vender nuevas, enciéndala en Configuración.
            </Alert>
          </Box>
        )}

        {/* Buscar con la tarjeta del cliente a la vista: encuentra la gift
            card en cualquier sucursal y abre su detalle.

            El QR de la tarjeta lleva su ENLACE, no el código, y el back acepta
            las tres cosas (código, enlace o token). Por eso el texto se manda
            tal cual se escribió: un token distingue mayúsculas de minúsculas y
            pasarlo a mayúsculas, como hacíamos antes, lo rompía */}
        <Box className='flex flex-wrap items-start gap-3' sx={{ px: 6, pb: 3 }}>
          <CustomTextField
            label='Buscar con el QR o el código'
            placeholder='Escaneá el QR o escribí GC-7K3P-9QXM'
            helperText='El lector pega el enlace del QR: no hace falta tocarlo'
            value={codigo}
            onChange={e => setCodigo(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') abrirPorCodigo()
            }}
            className='max-sm:is-full sm:is-[260px]'
          />
          <Button
            variant='outlined'
            sx={{ mt: 0.5 }}
            disabled={!codigo.trim() || buscarPorCodigo.isPending}
            onClick={abrirPorCodigo}
            startIcon={buscarPorCodigo.isPending ? <CircularProgress size={16} /> : <i className='tabler-search' />}
          >
            Abrir
          </Button>
        </Box>

        <Divider />

        <Box className='flex flex-wrap items-center justify-end gap-4 px-6 py-4'>
          <CustomTextField
            label='N° o últimos 4'
            placeholder='12 o 9QXM'
            value={busqueda}
            onChange={e => {
              setBusqueda(e.target.value.toUpperCase())
              setPage(1)
            }}
            className='max-sm:is-full sm:is-[170px]'
          />

          <CustomTextField
            select
            label='Estado'
            value={estado}
            onChange={e => {
              setEstado(e.target.value as GiftCardStatusFilter | 'all')
              setPage(1)
            }}
            className='max-sm:is-full sm:is-[190px]'
          >
            {ESTADOS.map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </CustomTextField>

          <CustomTextField
            select
            label='Dónde se vendió'
            value={canal}
            onChange={e => {
              setCanal(e.target.value as 'all' | 'in_store' | 'online')
              setPage(1)
            }}
            className='max-sm:is-full sm:is-[190px]'
          >
            <MenuItem value='all'>Todas</MenuItem>
            <MenuItem value='in_store'>En tienda</MenuItem>
            <MenuItem value='online'>En la web</MenuItem>
          </CustomTextField>

          {/* Se listan todos los tipos, también los apagados: una gift card
              vendida con un tipo que después se apagó sigue existiendo */}
          <CustomTextField
            select
            label='Tipo'
            value={typeId}
            onChange={e => {
              setTypeId(e.target.value === 'all' ? 'all' : Number(e.target.value))
              setPage(1)
            }}
            className='max-sm:is-full sm:is-[190px]'
          >
            <MenuItem value='all'>Todos</MenuItem>
            {(tipos || []).map(tipo => (
              <MenuItem key={tipo.id} value={tipo.id}>
                {tipo.name}
              </MenuItem>
            ))}
          </CustomTextField>

          <Button
            variant='outlined'
            sx={{ mt: 0.5 }}
            startIcon={<i className='tabler-file-spreadsheet' />}
            onClick={() => setExportando(true)}
          >
            Excel
          </Button>
        </Box>

        <Divider />

        {isError ? (
          <Box sx={{ p: 4 }}>
            <Alert severity='error'>Error al cargar las gift cards.</Alert>
          </Box>
        ) : isLoading ? (
          <Box sx={{ p: 6 }}>
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} height={48} sx={{ mb: 1 }} />
            ))}
          </Box>
        ) : giftCards.length === 0 ? (
          <Box sx={{ p: 8, textAlign: 'center' }}>
            <Typography color='text.secondary'>No hay gift cards con esos filtros</Typography>
          </Box>
        ) : (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>Gift card</th>
                  <th>Monto</th>
                  <th>Saldo</th>
                  <th>Estado</th>
                  <th>Vendida</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {giftCards.map(giftCard => {
                  const estadoChip = estadoDeLaGiftCard(giftCard)

                  return (
                    <tr
                      key={giftCard.id}
                      onClick={() => setDetalle(giftCard)}
                      style={{ cursor: 'pointer' }}
                      className='hover:bg-[var(--mui-palette-action-hover)]'
                    >
                      <td>
                        <Typography variant='body2' className='font-medium'>
                          {giftCard.maskedCode || `#${giftCard.id}`}
                        </Typography>
                        <Typography variant='caption' color='text.secondary'>
                          #{giftCard.id} · {giftCard.billing?.name || 'Sin nombre'}
                          {giftCard.type?.name ? ` · ${giftCard.type.name}` : ''}
                        </Typography>
                      </td>

                      {/* Lo cobrado, y debajo lo que la tarjeta vale de verdad
                          cuando el tipo regaló un bono */}
                      <td>
                        <Typography variant='body2'>{money(giftCard.amount)}</Typography>
                        {Number(giftCard.bonusAmount ?? 0) > 0 && (
                          <Typography variant='caption' color='success.main'>
                            vale {money(giftCard.value ?? giftCard.amount)}
                          </Typography>
                        )}
                      </td>

                      <td>
                        <Typography variant='body2' className='font-medium'>
                          {money(giftCard.balance)}
                        </Typography>
                      </td>

                      <td>
                        <Chip label={estadoChip.label} size='small' color={estadoChip.color} variant='tonal' />
                      </td>

                      <td>
                        <Typography variant='body2'>{formatDate(giftCard.createdAt)}</Typography>
                        <Typography variant='caption' color='text.secondary'>
                          {giftCard.branch?.name || '—'}
                          {giftCard.channel === 'online' ? ' · web' : ''}
                        </Typography>
                      </td>

                      <td onClick={event => event.stopPropagation()}>
                        <Box className='flex items-center gap-1'>
                          <Tooltip title='Ver detalle'>
                            <IconButton size='small' onClick={() => setDetalle(giftCard)}>
                              <i className='tabler-eye' />
                            </IconButton>
                          </Tooltip>

                          {/* El boton se dibuja solo si `canSendWhatsapp`: en
                              el resto de las filas no ocupa lugar */}
                          <WhatsappGiftCardButton giftCard={giftCard} variant='text' onMessage={showMessage} />

                          {/* Anular es de MANAGER y CASHIER (doc 18): el back
                              le responde 403 al admin y al supervisor */}
                          {giftCard.canVoid && !isAdminLike && (
                            <Tooltip title='Anular y devolver la plata'>
                              <IconButton size='small' color='error' onClick={() => setAAnular(giftCard)}>
                                <i className='tabler-ban' />
                              </IconButton>
                            </Tooltip>
                          )}
                        </Box>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <Divider />

        <TablePagination
          component='div'
          count={total}
          page={page - 1}
          onPageChange={(_, nueva) => setPage(nueva + 1)}
          rowsPerPage={pageSize}
          onRowsPerPageChange={e => {
            setPageSize(parseInt(e.target.value, 10))
            setPage(1)
          }}
          rowsPerPageOptions={[10, 25, 50]}
          labelRowsPerPage='Filas por página'
        />
      </Card>

      <SellGiftCardDialog open={vendiendo} onClose={() => setVendiendo(false)} showMessage={showMessage} />

      <GiftCardDetailsModal
        giftCard={detalle}
        onClose={() => setDetalle(null)}
        onFixContact={(giftCard, campo) => setCorrigiendo({ giftCard, campo })}
        onVoid={giftCard => {
          setDetalle(null)
          setAAnular(giftCard)
        }}
        onCancel={descartarla}
        showMessage={showMessage}
      />

      <VoidGiftCardDialog giftCard={aAnular} onClose={() => setAAnular(null)} showMessage={showMessage} />

      <ExportGiftCardsDialog
        open={exportandoExcel}
        onClose={() => setExportando(false)}
        filtros={{
          ...(estado !== 'all' ? { status: estado } : {}),
          ...(canal !== 'all' ? { channel: canal } : {}),
          ...(typeId !== 'all' ? { typeId } : {}),
          ...(branchId ? { branchId } : {})
        }}
        showMessage={showMessage}
      />

      <GiftCardTypesDialog open={viendoTipos} onClose={() => setViendoTipos(false)} />

      <GiftCardSettingsDialog open={configurando} onClose={() => setConfigurando(false)} showMessage={showMessage} />

      <FixGiftCardContactDialog
        giftCard={corrigiendo?.giftCard ?? null}
        campo={corrigiendo?.campo ?? 'email'}
        onClose={() => setCorrigiendo(null)}
        showMessage={showMessage}
      />

      <Snackbar
        open={!!snackbar}
        autoHideDuration={5000}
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

export default GiftCardsTable
