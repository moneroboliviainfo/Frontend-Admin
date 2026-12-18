'use client'

// El detalle de una gift card: su saldo, su factura y en qué ventas se gastó.
//
// Los botones salen de `canVoid` y `canCancel`, que el back calcula mirando
// el estado, el vencimiento, si ya se usó y si su factura se puede anular en
// SIAT. No se deciden acá: duplicar esas reglas llevaría a ofrecer un botón
// que después falla.

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import CircularProgress from '@mui/material/CircularProgress'

import tableStyles from '@core/styles/table.module.css'
import { getEstadoLabel } from '@/views/Dashboard/sales/list/components/orderFormatters'
import FacturaPrintMenu from '@/components/facturas/FacturaPrintMenu'
import WhatsappGiftCardButton from './WhatsappGiftCardButton'
import { telefonoParaMostrar } from './telefono'
import { useFacturarGiftCard, useGiftCard, useResendGiftCard } from '@/hooks/useGiftCards'
import { useUserRole } from '@/hooks/useUserRole'
import type { GiftCard } from '@/types/api/giftCards'

type Props = {
  giftCard: GiftCard | null
  onClose: () => void
  onVoid: (giftCard: GiftCard) => void
  onCancel: (giftCard: GiftCard) => void
  onFixContact: (giftCard: GiftCard, campo: 'email' | 'celular') => void
  showMessage: (message: string, severity: 'success' | 'error') => void
}

const money = (valor: string | number | null | undefined) => `Bs ${Number(valor ?? 0).toFixed(2)}`

const formatDate = (valor: string | null | undefined) => (valor ? new Date(valor).toLocaleString('es-BO') : '—')

// `expiresAt` es la medianoche en que deja de valer: el último día válido es
// el anterior a ese instante
const diaDeVencimiento = (valor: string | null | undefined) =>
  valor ? new Date(new Date(valor).getTime() - 1).toLocaleDateString('es-BO') : null

export const estadoDeLaGiftCard = (
  giftCard: GiftCard
): { label: string; color: 'success' | 'warning' | 'error' | 'secondary' } => {
  if (giftCard.status === 'voided') return { label: 'Anulada', color: 'error' }
  if (giftCard.status === 'cancelled') return { label: 'Descartada', color: 'secondary' }

  // Se pasó el plazo para pagarla: compra fallida, hay que venderla de nuevo.
  // El back no tiene un estado propio para esto (doc 18 §2.4)
  if (giftCard.status === 'pending_payment' && giftCard.paymentExpired)
    return { label: 'Venció sin pagar', color: 'secondary' }
  if (giftCard.status === 'pending_payment') return { label: 'Esperando el pago', color: 'warning' }
  if (giftCard.expired) return { label: 'Vencida', color: 'secondary' }
  if (Number(giftCard.available) <= 0) return { label: 'Usada', color: 'secondary' }

  return { label: 'Activa', color: 'success' }
}

const Fila = ({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) => (
  <Box className='flex items-center justify-between' sx={{ py: 0.5 }}>
    <Typography variant='body2' color='text.secondary'>
      {etiqueta}
    </Typography>
    <Typography variant='body2'>{children}</Typography>
  </Box>
)

const GiftCardDetailsModal = ({ giftCard: fila, onClose, onVoid, onCancel, onFixContact, showMessage }: Props) => {
  const facturar = useFacturarGiftCard()
  const reenviar = useResendGiftCard()
  const { isAdminLike } = useUserRole()

  // La fila del listado no trae `redemptions` ni el código completo: eso solo
  // viene en el detalle. Se pinta la fila mientras llega, para que la ventana
  // abra en el acto, y después se reemplaza.
  //
  // Sigue preguntando mientras no haya factura: la de emisión se emite en
  // paralelo a la venta y aparece unos segundos después
  const esperandoFactura = !!fila && fila.status === 'active' && !fila.factura
  const { data: alDia, isFetching } = useGiftCard(fila?.id ?? null, esperandoFactura)

  // Anular y descartar son de MANAGER y CASHIER (doc 18): al admin y al
  // supervisor el back les responde 403, así que ni se les ofrece
  const puedeOperar = !isAdminLike

  const giftCard = alDia || fila

  if (!giftCard) return null

  const estado = estadoDeLaGiftCard(giftCard)
  const vence = diaDeVencimiento(giftCard.expiresAt)

  // Se listan todos, también los que ya no descuentan saldo: esconderlos deja
  // sin explicación un saldo que no cuadra con la lista. `counted` lo calcula
  // el back (un consumo reemplazado, o la venta cancelada o vencida)
  const consumos = giftCard.redemptions || []

  const reenviarla = async () => {
    try {
      const respuesta = await reenviar.mutateAsync(giftCard.id)

      showMessage(`Gift card reenviada a ${respuesta.sentTo}`, 'success')
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo reenviar la gift card', 'error')
    }
  }

  const reintentarFactura = async (contingencia: boolean) => {
    try {
      await facturar.mutateAsync({ id: giftCard.id, contingencia })
      showMessage('Factura emitida', 'success')
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo emitir la factura', 'error')
    }
  }

  return (
    <Dialog open onClose={onClose} maxWidth='sm' fullWidth>
      <DialogTitle>
        <Box className='flex flex-wrap items-center gap-3'>
          <span>Gift card #{giftCard.id}</span>
          <Chip label={estado.label} size='small' color={estado.color} variant='tonal' />
          <Chip
            label={giftCard.channel === 'online' ? 'Comprada en la web' : 'Vendida en tienda'}
            size='small'
            variant='outlined'
          />
        </Box>
      </DialogTitle>

      <DialogContent>
        {/* Lo que importa acá es A DÓNDE se envió, no el código: el personal
            nunca lo ve completo (llega `GC-****-9QXM`) y el cliente lo tiene
            en su correo. Por eso el recuadro grande es el correo */}
        <Box sx={{ p: 3, mb: 4, bgcolor: 'action.hover', borderRadius: 1 }}>
          <Typography variant='caption' color='text.secondary'>
            {giftCard.status === 'pending_payment' ? 'Se enviará a' : 'Enviada a'}
          </Typography>
          <Typography variant='h6' fontWeight='bold' sx={{ wordBreak: 'break-all' }}>
            {giftCard.email || 'Sin correo'}
          </Typography>
          <Typography variant='caption' color='text.secondary'>
            {giftCard.maskedCode || giftCard.code || 'Sin código todavía'}
            {giftCard.status === 'pending_payment'
              ? ' · se envía cuando se pague'
              : vence
                ? ` · vence el ${vence}`
                : ' · no vence'}
          </Typography>

          <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 1 }}>
            Celular: {telefonoParaMostrar(giftCard.phone)}
          </Typography>

          {/* Reenviar es de todos los roles; corregir la dirección, solo de
              admin y supervisor (si el cajero pudiera, podría mandársela a él) */}
          <Box className='flex flex-wrap gap-2' sx={{ mt: 3 }}>
            <WhatsappGiftCardButton giftCard={giftCard} onMessage={showMessage} />

            {giftCard.status === 'active' && !!giftCard.email && (
              <Button
                size='small'
                variant='outlined'
                disabled={reenviar.isPending}
                startIcon={reenviar.isPending ? <CircularProgress size={14} /> : <i className='tabler-mail-forward' />}
                onClick={reenviarla}
              >
                {reenviar.isPending ? 'Reenviando...' : 'Reenviar'}
              </Button>
            )}

            {isAdminLike && ['active', 'pending_payment'].includes(giftCard.status) && (
              <>
                <Button
                  size='small'
                  startIcon={<i className='tabler-mail-cog' />}
                  onClick={() => onFixContact(giftCard, 'email')}
                >
                  Corregir correo
                </Button>

                {/* También carga el celular de una vendida antes del 15/12,
                    que sin eso no se puede mandar por WhatsApp */}
                <Button
                  size='small'
                  startIcon={<i className='tabler-device-mobile-message' />}
                  onClick={() => onFixContact(giftCard, 'celular')}
                >
                  {giftCard.phone ? 'Corregir celular' : 'Cargar celular'}
                </Button>
              </>
            )}
          </Box>
        </Box>

        {/* Quién la mandó por WhatsApp la última vez: evita que dos personas
            se la manden de nuevo al mismo cliente */}
        {giftCard.whatsappSentAt && (
          <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 2 }}>
            Enviada por WhatsApp el {formatDate(giftCard.whatsappSentAt)}
            {giftCard.whatsappSentBy ? ` por ${giftCard.whatsappSentBy.name}` : ''}.
          </Typography>
        )}

        {giftCard.phoneUpdatedAt && (
          <Alert severity='info' sx={{ mb: 4 }}>
            Celular corregido por {giftCard.phoneUpdatedBy?.name || 'alguien'} el {formatDate(giftCard.phoneUpdatedAt)}
            {giftCard.previousPhone ? ` (antes: ${telefonoParaMostrar(giftCard.previousPhone)})` : ''}.
            {giftCard.phoneUpdateNote ? ` “${giftCard.phoneUpdateNote}”` : ''}
          </Alert>
        )}

        {/* El rastro de un correo corregido: quién, cuándo y por qué */}
        {giftCard.emailUpdatedAt && (
          <Alert severity='info' sx={{ mb: 4 }}>
            Correo corregido por {giftCard.emailUpdatedBy?.name || 'alguien'} el {formatDate(giftCard.emailUpdatedAt)}
            {giftCard.previousEmail ? ` (antes: ${giftCard.previousEmail})` : ''}.
            {giftCard.emailUpdateNote ? ` “${giftCard.emailUpdateNote}”` : ''}
          </Alert>
        )}

        <Fila etiqueta='Tipo'>{giftCard.type?.name || '—'}</Fila>
        <Fila etiqueta='Monto cobrado'>{money(giftCard.amount)}</Fila>

        {/* El bono es lo que la tienda regala: no se cobró ni se facturó, pero
            se puede gastar igual */}
        {Number(giftCard.bonusAmount ?? 0) > 0 && (
          <>
            <Fila etiqueta='Bono de regalo'>+{money(giftCard.bonusAmount)}</Fila>
            <Fila etiqueta='Vale'>
              <strong>{money(giftCard.value ?? giftCard.amount)}</strong>
            </Fila>
          </>
        )}

        {/* Mientras espera el pago, un bono sorpresa todavía no se sorteó */}
        {giftCard.status === 'pending_payment' && giftCard.bonusMin && giftCard.bonusMax && (
          <Fila etiqueta='Bono sorpresa'>
            entre {money(giftCard.bonusMin)} y {money(giftCard.bonusMax)}
          </Fila>
        )}

        <Fila etiqueta='Usado'>{money(giftCard.used)}</Fila>
        <Fila etiqueta='Saldo'>
          <strong>{money(giftCard.balance)}</strong>
        </Fila>

        {giftCard.expired && Number(giftCard.expiredBalance) > 0 && (
          <Alert severity='warning' sx={{ mt: 2 }}>
            Venció con {money(giftCard.expiredBalance)} sin usar.
          </Alert>
        )}

        {/* El regalo: si tiene algo de esto, es para otra persona */}
        {(giftCard.recipientName || giftCard.senderName || giftCard.message) && (
          <>
            <Divider sx={{ my: 3 }} />
            {giftCard.recipientName && <Fila etiqueta='Para'>{giftCard.recipientName}</Fila>}
            {giftCard.senderName && <Fila etiqueta='De parte de'>{giftCard.senderName}</Fila>}
            {giftCard.message && (
              <Typography variant='body2' sx={{ mt: 1, fontStyle: 'italic' }}>
                “{giftCard.message}”
              </Typography>
            )}
          </>
        )}

        <Divider sx={{ my: 3 }} />

        <Fila etiqueta='Sucursal'>{giftCard.branch?.name || '—'}</Fila>
        <Fila etiqueta='Vendida por'>{giftCard.issuedBy?.name || (giftCard.channel === 'online' ? 'Web' : '—')}</Fila>
        <Fila etiqueta='Cliente'>{giftCard.billing?.name || '—'}</Fila>
        <Fila etiqueta='Vendida el'>{formatDate(giftCard.createdAt)}</Fila>
        <Fila etiqueta='Cobrada el'>{formatDate(giftCard.activatedAt)}</Fila>

        {giftCard.status === 'voided' && (
          <>
            <Divider sx={{ my: 3 }} />
            <Fila etiqueta='Anulada por'>{giftCard.voidedBy?.name || '—'}</Fila>
            <Fila etiqueta='Anulada el'>{formatDate(giftCard.voidedAt)}</Fila>
            {giftCard.voidNote && (
              <Typography variant='body2' sx={{ mt: 1, fontStyle: 'italic' }}>
                “{giftCard.voidNote}”
              </Typography>
            )}
          </>
        )}

        <Divider sx={{ my: 3 }} />

        <Box className='flex flex-wrap items-center justify-between gap-2'>
          <Typography variant='body2' color='text.secondary'>
            Factura de emisión
          </Typography>

          {giftCard.factura ? (
            <Box className='flex items-center gap-2'>
              <Chip
                label={`N° ${giftCard.factura.numeroFactura} · ${giftCard.factura.estado}`}
                size='small'
                variant='tonal'
                color={giftCard.factura.estado === 'VALIDADA' ? 'success' : 'warning'}
              />

              {/* Los mismos impresores que una factura de venta: la gift
                  card trae su factura completa en el detalle por id */}
              <FacturaPrintMenu factura={giftCard.factura} variant='text' onMessage={showMessage} />
            </Box>
          ) : giftCard.status === 'active' ? (
            <Box className='flex gap-1'>
              <Button size='small' disabled={facturar.isPending} onClick={() => reintentarFactura(false)}>
                Reintentar
              </Button>
              <Button size='small' disabled={facturar.isPending} onClick={() => reintentarFactura(true)}>
                Contingencia
              </Button>
            </Box>
          ) : (
            <Typography variant='body2' color='text.secondary'>
              {esperandoFactura ? 'Emitiéndose...' : 'Todavía no hay'}
            </Typography>
          )}
        </Box>

        {consumos.length > 0 && (
          <>
            <Divider sx={{ my: 3 }} />
            <Typography variant='body2' className='font-medium' sx={{ mb: 2 }}>
              Dónde se usó
            </Typography>

            <div className='overflow-x-auto'>
              <table className={tableStyles.table}>
                <thead>
                  <tr>
                    <th>Venta</th>
                    <th>Monto</th>
                    <th>Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {consumos.map(consumo => {
                    // `counted` puede no venir (datos viejos): sin el campo se
                    // cae al rastro de siempre, el consumo reemplazado
                    const cuenta = consumo.counted ?? !consumo.voidedAt

                    return (
                      <tr key={consumo.id} style={cuenta ? undefined : { opacity: 0.6 }}>
                        <td>
                          {/* El numero de la venta, no la version donde se
                              cobro: una venta corregida es una sola venta */}
                          <Typography variant='body2'>#{consumo.order.saleId ?? consumo.order.id}</Typography>
                          <Typography variant='caption' color='text.secondary'>
                            {consumo.order.branch?.name}
                            {consumo.order.saleStatus ? ` · ${getEstadoLabel(consumo.order.saleStatus)}` : ''}
                          </Typography>
                        </td>
                        <td>
                          <Typography variant='body2'>{money(consumo.amount)}</Typography>
                          {!cuenta && (
                            <Chip label='No descuenta saldo' size='small' variant='tonal' color='secondary' />
                          )}
                        </td>
                        <td>
                          <Typography variant='body2'>{formatDate(consumo.createdAt)}</Typography>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </DialogContent>

      <DialogActions sx={{ gap: 1, flexWrap: 'wrap' }}>
        {/* El back ya decidió si se puede: acá solo se ofrece */}
        {giftCard.canCancel && puedeOperar && (
          <Button color='secondary' onClick={() => onCancel(giftCard)}>
            Descartar
          </Button>
        )}

        {giftCard.canVoid && puedeOperar && (
          <Button color='error' startIcon={<i className='tabler-ban' />} onClick={() => onVoid(giftCard)}>
            Anular y devolver
          </Button>
        )}

        {(giftCard.canVoid || giftCard.canCancel) && !puedeOperar && (
          <Typography variant='caption' color='text.secondary'>
            Anular o descartar una gift card lo hace el cajero o el encargado de la sucursal.
          </Typography>
        )}

        {(facturar.isPending || isFetching) && <CircularProgress size={20} />}

        <Box sx={{ flex: 1 }} />

        <Button variant='contained' onClick={onClose}>
          Cerrar
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default GiftCardDetailsModal
