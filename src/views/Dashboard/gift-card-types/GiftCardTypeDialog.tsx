'use client'

// Crear o editar un tipo de gift card (doc 18 §10).
//
// Las reglas que el backend hace cumplir y acá se arman como opciones, para
// que no se pueda ni intentar una combinación inválida:
//   - el monto es FIJO o LIBRE, nunca los dos
//   - el bono es FIJO o SORPRESA (un rango que se sortea al pagarse), o nada
//
// Las imágenes se suben aparte (`POST /multimedia`) y al tipo se le manda la
// URL. Tienen que medir 1600 × 600: se mide el archivo antes de subirlo, así
// el error sale en el momento y no como un 400 después de guardar.

import { useEffect, useState } from 'react'

import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Divider from '@mui/material/Divider'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'

import CustomTextField from '@core/components/mui/TextField'
import {
  useCreateGiftCardType,
  usePreviewGiftCardType,
  useUpdateGiftCardType,
  useUploadGiftCardTypeImage
} from '@/hooks/useGiftCardTypes'
import type { GiftCardType, GiftCardTypeRequest } from '@/types/api/giftCardTypes'

type Props = {

  // null = crear uno nuevo
  tipo: GiftCardType | null
  open: boolean
  onClose: () => void
  showMessage: (mensaje: string, severidad: 'success' | 'error') => void
}

const ANCHO_IMAGEN = 1600
const ALTO_IMAGEN = 600

// El back acepta la misma proporción con 2 % de tolerancia
const proporcionValida = (ancho: number, alto: number) =>
  Math.abs(ancho / alto - ANCHO_IMAGEN / ALTO_IMAGEN) / (ANCHO_IMAGEN / ALTO_IMAGEN) <= 0.02

const medirImagen = (file: File): Promise<{ ancho: number; alto: number }> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve({ ancho: img.naturalWidth, alto: img.naturalHeight })
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('No se pudo leer la imagen'))
    }

    img.src = url
  })

const aNumero = (valor: string) => parseFloat(valor.replace(',', '.'))

const GiftCardTypeDialog = ({ tipo, open, onClose, showMessage }: Props) => {
  const crear = useCreateGiftCardType()
  const actualizar = useUpdateGiftCardType()
  const subirImagen = useUploadGiftCardTypeImage()
  const vistaPrevia = usePreviewGiftCardType()

  const [nombre, setNombre] = useState('')
  const [descripcion, setDescripcion] = useState('')

  const [tipoDeMonto, setTipoDeMonto] = useState<'fijo' | 'libre'>('fijo')
  const [montoFijo, setMontoFijo] = useState('')
  const [montoMin, setMontoMin] = useState('')
  const [montoMax, setMontoMax] = useState('')

  const [tipoDeBono, setTipoDeBono] = useState<'ninguno' | 'fijo' | 'sorpresa'>('ninguno')
  const [bonoFijo, setBonoFijo] = useState('')
  const [bonoMin, setBonoMin] = useState('')
  const [bonoMax, setBonoMax] = useState('')

  const [temporada, setTemporada] = useState<'permanente' | 'temporada'>('permanente')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')

  const [tope, setTope] = useState('')
  const [enTienda, setEnTienda] = useState(true)
  const [enLaWeb, setEnLaWeb] = useState(true)
  const [activo, setActivo] = useState(true)
  const [orden, setOrden] = useState('')

  const [portada, setPortada] = useState<string | null>(null)
  const [fondo, setFondo] = useState<string | null>(null)
  const [errorImagen, setErrorImagen] = useState('')

  const [previa, setPrevia] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return

    setNombre(tipo?.name || '')
    setDescripcion(tipo?.description || '')

    setTipoDeMonto(tipo?.minAmount ? 'libre' : 'fijo')
    setMontoFijo(tipo?.fixedAmount ? String(Number(tipo.fixedAmount)) : '')
    setMontoMin(tipo?.minAmount ? String(Number(tipo.minAmount)) : '')
    setMontoMax(tipo?.maxAmount ? String(Number(tipo.maxAmount)) : '')

    setTipoDeBono(tipo?.bonusMin ? 'sorpresa' : tipo?.bonusAmount && Number(tipo.bonusAmount) > 0 ? 'fijo' : 'ninguno')
    setBonoFijo(tipo?.bonusAmount ? String(Number(tipo.bonusAmount)) : '')
    setBonoMin(tipo?.bonusMin ? String(Number(tipo.bonusMin)) : '')
    setBonoMax(tipo?.bonusMax ? String(Number(tipo.bonusMax)) : '')

    setTemporada(tipo?.saleStartDate ? 'temporada' : 'permanente')
    setDesde(tipo?.saleStartDate || '')
    setHasta(tipo?.saleEndDate || '')

    setTope(tipo?.stockLimit === null || tipo?.stockLimit === undefined ? '' : String(tipo.stockLimit))
    setEnTienda(tipo?.availableInStore ?? true)
    setEnLaWeb(tipo?.availableOnline ?? true)
    setActivo(tipo?.active ?? true)
    setOrden(tipo?.sortOrder === null || tipo?.sortOrder === undefined ? '' : String(tipo.sortOrder))

    setPortada(tipo?.coverImageUrl || null)
    setFondo(tipo?.backgroundImageUrl || null)
    setErrorImagen('')
    setPrevia(null)
  }, [open, tipo])

  const elegirImagen = async (file: File | undefined, cual: 'portada' | 'fondo') => {
    if (!file) return

    setErrorImagen('')

    try {
      const { ancho, alto } = await medirImagen(file)

      if (!proporcionValida(ancho, alto)) {
        setErrorImagen(
          `La imagen mide ${ancho} × ${alto}. Tiene que ser de ${ANCHO_IMAGEN} × ${ALTO_IMAGEN} (o la misma proporción).`
        )

        return
      }

      const url = await subirImagen.mutateAsync(file)

      if (cual === 'portada') setPortada(url)
      else setFondo(url)

      setPrevia(null)
    } catch (error: any) {
      setErrorImagen(error?.response?.data?.message || error?.message || 'No se pudo subir la imagen')
    }
  }

  // --- Validación, con los mismos límites que el backend

  const nombreMal = !nombre.trim() || nombre.trim().length > 60

  const fijo = aNumero(montoFijo)
  const minimo = aNumero(montoMin)
  const maximo = aNumero(montoMax)

  const montoMal =
    tipoDeMonto === 'fijo'
      ? !montoFijo.trim() || isNaN(fijo) || fijo <= 0
      : !montoMin.trim() || isNaN(minimo) || minimo <= 0 || (!!montoMax.trim() && (isNaN(maximo) || maximo < minimo))

  const bFijo = aNumero(bonoFijo)
  const bMin = aNumero(bonoMin)
  const bMax = aNumero(bonoMax)

  // El bono sorpresa va de 5 en 5, desde 5, y el máximo tiene que ser mayor
  const bonoMal =
    tipoDeBono === 'fijo'
      ? !bonoFijo.trim() || isNaN(bFijo) || bFijo <= 0
      : tipoDeBono === 'sorpresa'
        ? !bonoMin.trim() ||
          !bonoMax.trim() ||
          isNaN(bMin) ||
          isNaN(bMax) ||
          bMin < 5 ||
          bMin % 5 !== 0 ||
          bMax % 5 !== 0 ||
          bMax <= bMin
        : false

  // El backend exige las dos fechas o ninguna, y la primera <= la ultima
  const fechasMal = temporada === 'temporada' && (!desde || !hasta || desde > hasta)

  const puedeGuardar = !nombreMal && !montoMal && !bonoMal && !fechasMal && (enTienda || enLaWeb)

  const cuerpo = (): GiftCardTypeRequest => ({
    name: nombre.trim(),
    description: descripcion.trim() || null,

    // Mandar el otro en null es lo que deja pasar un tipo de fijo a libre
    fixedAmount: tipoDeMonto === 'fijo' ? fijo : null,
    minAmount: tipoDeMonto === 'libre' ? minimo : null,
    maxAmount: tipoDeMonto === 'libre' && montoMax.trim() ? maximo : null,

    bonusAmount: tipoDeBono === 'fijo' ? bFijo : null,
    bonusMin: tipoDeBono === 'sorpresa' ? bMin : null,
    bonusMax: tipoDeBono === 'sorpresa' ? bMax : null,

    // Las dos en null lo vuelven permanente
    saleStartDate: temporada === 'temporada' ? desde : null,
    saleEndDate: temporada === 'temporada' ? hasta : null,

    stockLimit: tope.trim() ? parseInt(tope, 10) : null,
    availableInStore: enTienda,
    availableOnline: enLaWeb,
    active: activo,
    sortOrder: orden.trim() ? parseInt(orden, 10) : null,
    coverImageUrl: portada,
    backgroundImageUrl: fondo
  })

  const verComoQueda = async () => {
    try {
      const imagen = await vistaPrevia.mutateAsync({
        ...(tipo ? { typeId: tipo.id } : {}),
        typeName: nombre.trim() || 'Gift Card Monero',
        amount: tipoDeMonto === 'fijo' ? fijo || 300 : minimo || 300,
        ...(tipoDeBono === 'fijo' && bFijo > 0 ? { bonusAmount: bFijo } : {}),
        ...(tipoDeBono === 'sorpresa' && bMax > 0 ? { bonusAmount: bMax } : {}),
        coverImageUrl: portada,
        backgroundImageUrl: fondo,
        recipientName: 'María',
        senderName: 'Juan',
        message: '¡Feliz cumpleaños! Elegí lo que más te guste.'
      })

      setPrevia(URL.createObjectURL(imagen))
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo armar la vista previa', 'error')
    }
  }

  const guardar = async () => {
    try {
      if (tipo) await actualizar.mutateAsync({ id: tipo.id, data: cuerpo() })
      else await crear.mutateAsync(cuerpo())

      showMessage(tipo ? 'Tipo actualizado' : 'Tipo creado', 'success')
      onClose()
    } catch (error: any) {
      showMessage(error?.response?.data?.message || 'No se pudo guardar el tipo', 'error')
    }
  }

  const guardando = crear.isPending || actualizar.isPending

  return (
    <Dialog open={open} onClose={guardando ? undefined : onClose} maxWidth='md' fullWidth>
      <DialogTitle>{tipo ? `Editar "${tipo.name}"` : 'Nuevo tipo de gift card'}</DialogTitle>

      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5, mt: 1 }}>
          {/* El asterisco marca lo que el backend exige: el nombre y el monto.
              Todo lo demás tiene un valor por defecto razonable */}
          <CustomTextField
            fullWidth
            label='Nombre *'
            placeholder='Clásica, Gold VIP…'
            value={nombre}
            error={!!nombre && nombreMal}
            helperText={`Es lo que ve el cliente al elegir. No se puede repetir. ${nombre.trim().length}/60`}
            inputProps={{ maxLength: 60 }}
            onChange={e => setNombre(e.target.value)}
          />

          <CustomTextField
            fullWidth
            multiline
            rows={2}
            label='Descripción'
            placeholder='Opcional: una línea que acompaña al nombre'
            value={descripcion}
            inputProps={{ maxLength: 300 }}
            helperText={`Opcional · ${descripcion.trim().length}/300`}
            onChange={e => setDescripcion(e.target.value)}
          />

          <Divider textAlign='left'>
            <Typography variant='caption' color='text.secondary'>
              CUÁNTO VALE
            </Typography>
          </Divider>

          <CustomTextField
            select
            fullWidth
            label='Tipo de monto *'
            value={tipoDeMonto}
            onChange={e => setTipoDeMonto(e.target.value as 'fijo' | 'libre')}
          >
            <MenuItem value='fijo'>Fijo — el cliente no elige</MenuItem>
            <MenuItem value='libre'>Libre — el cliente elige cuánto, dentro de un rango</MenuItem>
          </CustomTextField>

          {tipoDeMonto === 'fijo' ? (
            <CustomTextField
              fullWidth
              label='Monto *'
              value={montoFijo}
              error={!!montoFijo && montoMal}
              onChange={e => setMontoFijo(e.target.value.replace(/[^0-9.,]/g, ''))}
              InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
            />
          ) : (
            <Box className='flex flex-wrap gap-4'>
              <CustomTextField
                label='Mínimo *'
                value={montoMin}
                error={!!montoMin && montoMal}
                onChange={e => setMontoMin(e.target.value.replace(/[^0-9.,]/g, ''))}
                InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
                className='max-sm:is-full sm:is-[180px]'
              />
              <CustomTextField
                label='Máximo'
                value={montoMax}
                helperText='Vacío = sin tope'
                onChange={e => setMontoMax(e.target.value.replace(/[^0-9.,]/g, ''))}
                InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
                className='max-sm:is-full sm:is-[180px]'
              />
            </Box>
          )}

          <Divider textAlign='left'>
            <Typography variant='caption' color='text.secondary'>
              BONO DE REGALO
            </Typography>
          </Divider>

          <CustomTextField
            select
            fullWidth
            label='Bono'
            value={tipoDeBono}
            helperText='El bono se regala: el cliente paga el monto y la tarjeta vale monto + bono. No se factura.'
            onChange={e => setTipoDeBono(e.target.value as 'ninguno' | 'fijo' | 'sorpresa')}
          >
            <MenuItem value='ninguno'>Sin bono</MenuItem>
            <MenuItem value='fijo'>Fijo — siempre el mismo</MenuItem>
            <MenuItem value='sorpresa'>Sorpresa — se sortea al pagarse</MenuItem>
          </CustomTextField>

          {tipoDeBono === 'fijo' && (
            <CustomTextField
              fullWidth
              label='Bono'
              value={bonoFijo}
              error={!!bonoFijo && bonoMal}
              onChange={e => setBonoFijo(e.target.value.replace(/[^0-9.,]/g, ''))}
              InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
            />
          )}

          {tipoDeBono === 'sorpresa' && (
            <Box>
              <Box className='flex flex-wrap gap-4'>
                <CustomTextField
                  label='Desde'
                  value={bonoMin}
                  error={!!bonoMin && bonoMal}
                  onChange={e => setBonoMin(e.target.value.replace(/\D/g, ''))}
                  InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
                  className='max-sm:is-full sm:is-[180px]'
                />
                <CustomTextField
                  label='Hasta'
                  value={bonoMax}
                  error={!!bonoMax && bonoMal}
                  onChange={e => setBonoMax(e.target.value.replace(/\D/g, ''))}
                  InputProps={{ startAdornment: <InputAdornment position='start'>Bs</InputAdornment> }}
                  className='max-sm:is-full sm:is-[180px]'
                />
              </Box>
              <Typography variant='caption' color='text.secondary'>
                De 5 en 5 y desde 5 (5, 10, 15…). El monto se sortea recién cuando el cliente paga: hasta entonces la
                tarjeta muestra el rango.
              </Typography>
            </Box>
          )}

          <Divider textAlign='left'>
            <Typography variant='caption' color='text.secondary'>
              DÓNDE SE OFRECE
            </Typography>
          </Divider>

          <Box>
            <Box className='flex flex-wrap gap-6'>
              <FormControlLabel
                control={<Switch checked={enTienda} onChange={e => setEnTienda(e.target.checked)} />}
                label='En la tienda'
              />
              <FormControlLabel
                control={<Switch checked={enLaWeb} onChange={e => setEnLaWeb(e.target.checked)} />}
                label='En la web'
              />
            </Box>
            <Typography variant='caption' color={!enTienda && !enLaWeb ? 'error' : 'text.secondary'}>
              {!enTienda && !enLaWeb
                ? 'Tiene que ofrecerse en algún lado.'
                : 'Dónde puede elegirlo el cliente al comprar.'}
            </Typography>
          </Box>

          <Box>
            <FormControlLabel
              control={<Switch checked={activo} onChange={e => setActivo(e.target.checked)} />}
              label='Activo'
            />
            <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
              Apagado no se ofrece ni se puede vender. Las gift cards ya vendidas de este tipo siguen valiendo: un
              tipo nunca se borra, se apaga.
            </Typography>
          </Box>

          {/* Permanente o de temporada, como los descuentos: la temporada
              empieza y termina sola, sin que nadie toque el interruptor */}
          <CustomTextField
            select
            fullWidth
            label='Cuándo se vende'
            value={temporada}
            onChange={e => setTemporada(e.target.value as 'permanente' | 'temporada')}
          >
            <MenuItem value='permanente'>Siempre</MenuItem>
            <MenuItem value='temporada'>Solo entre dos fechas (Navidad, Día de la Madre…)</MenuItem>
          </CustomTextField>

          {temporada === 'temporada' && (
            <Box>
              <Box className='flex flex-wrap gap-4'>
                <CustomTextField
                  type='date'
                  label='Desde *'
                  value={desde}
                  error={!!desde && !!hasta && desde > hasta}
                  onChange={e => setDesde(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  className='max-sm:is-full sm:is-[180px]'
                />
                <CustomTextField
                  type='date'
                  label='Hasta *'
                  value={hasta}
                  error={!!desde && !!hasta && desde > hasta}
                  onChange={e => setHasta(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  className='max-sm:is-full sm:is-[180px]'
                />
              </Box>
              <Typography variant='caption' color={fechasMal ? 'error' : 'text.secondary'}>
                {fechasMal
                  ? 'Van las dos fechas, y la primera no puede ser posterior a la última.'
                  : 'Días completos: se vende desde las 00:00 del primero hasta las 23:59 del último. Las ya vendidas no se tocan cuando termina.'}
              </Typography>
            </Box>
          )}

          <Box className='flex flex-wrap gap-4'>
            <Box>
              <CustomTextField
                type='number'
                label='Tope de venta'
                value={tope}
                onChange={e => setTope(e.target.value)}
                inputProps={{ min: 1 }}
                className='is-[180px]'
              />
              <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                {tipo?.stockLimit ? `Vendidas: ${tipo.sold}. ` : ''}
                Vacío = sin tope
              </Typography>
            </Box>

            <Box>
              <CustomTextField
                type='number'
                label='Orden'
                value={orden}
                onChange={e => setOrden(e.target.value)}
                className='is-[140px]'
              />
              <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                Menor aparece primero
              </Typography>
            </Box>
          </Box>

          <Divider textAlign='left'>
            <Typography variant='caption' color='text.secondary'>
              DISEÑO DE LA TARJETA
            </Typography>
          </Divider>

          <Alert severity='info'>
            Las dos imágenes van de <strong>1600 × 600</strong>. La <strong>portada</strong> es la parte de arriba;
            el <strong>fondo</strong> va detrás de los datos (monto, código, mensaje).
            <br />
            El fondo tiene que ser <strong>solo color y adornos</strong>: los textos, el recuadro del mensaje, las
            líneas del marco y el de la fecha los dibuja el sistema encima. Si vienen en la imagen, se ven dos veces.
          </Alert>

          {errorImagen && <Alert severity='error'>{errorImagen}</Alert>}

          <Box className='flex flex-wrap gap-6'>
            {(['portada', 'fondo'] as const).map(cual => {
              const url = cual === 'portada' ? portada : fondo

              return (
                <Box key={cual} sx={{ flex: '1 1 260px' }}>
                  <Typography variant='body2' className='font-medium' sx={{ mb: 2 }}>
                    {cual === 'portada' ? 'Portada' : 'Fondo de la información'}
                  </Typography>

                  {url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={url}
                      alt={cual}
                      style={{ width: '100%', borderRadius: 6, marginBottom: 8, display: 'block' }}
                    />
                  )}

                  <Box className='flex flex-wrap gap-2'>
                    <Button component='label' size='small' variant='outlined' disabled={subirImagen.isPending}>
                      {url ? 'Cambiar' : 'Subir'}
                      <input
                        hidden
                        type='file'
                        accept='image/*'
                        onChange={e => elegirImagen(e.target.files?.[0], cual)}
                      />
                    </Button>

                    {url && (
                      <Button
                        size='small'
                        color='secondary'
                        onClick={() => {
                          if (cual === 'portada') setPortada(null)
                          else setFondo(null)
                          setPrevia(null)
                        }}
                      >
                        Quitar
                      </Button>
                    )}
                  </Box>
                </Box>
              )
            })}
          </Box>

          <Box>
            <Button
              variant='outlined'
              disabled={vistaPrevia.isPending || nombreMal}
              startIcon={vistaPrevia.isPending ? <CircularProgress size={16} /> : <i className='tabler-eye' />}
              onClick={verComoQueda}
            >
              {vistaPrevia.isPending ? 'Armando...' : 'Ver cómo queda'}
            </Button>
            <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 1 }}>
              La arma el servidor con datos de ejemplo, igual que una tarjeta vendida. No guarda nada.
            </Typography>
          </Box>

        </Box>
      </DialogContent>

      <DialogActions sx={{ p: 4, gap: 2 }}>
        <Button onClick={onClose} variant='outlined' disabled={guardando}>
          Cancelar
        </Button>
        <Button
          variant='contained'
          onClick={guardar}
          disabled={!puedeGuardar || guardando}
          startIcon={guardando ? <CircularProgress size={16} color='inherit' /> : <i className='tabler-device-floppy' />}
        >
          {guardando ? 'Guardando...' : tipo ? 'Guardar cambios' : 'Crear tipo'}
        </Button>
      </DialogActions>

      {/* La tarjeta armada, en su propia ventana: dentro del formulario
          quedaba al final de todo y había que bajar hasta el fondo para
          verla, con los campos que se estaban probando fuera de la vista */}
      <Dialog open={!!previa} onClose={() => setPrevia(null)} maxWidth='sm' fullWidth>
        <DialogTitle className='flex items-center justify-between'>
          <span>Así queda la tarjeta</span>
          <IconButton size='small' onClick={() => setPrevia(null)}>
            <i className='tabler-x' />
          </IconButton>
        </DialogTitle>

        <DialogContent>
          {previa && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previa} alt='Así queda la tarjeta' style={{ width: '100%', borderRadius: 6 }} />
          )}

          <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 2 }}>
            La arma el servidor con datos de ejemplo, igual que una tarjeta vendida. Nada de esto se guardó
            todavía.
          </Typography>
        </DialogContent>

        <DialogActions>
          <Button variant='contained' onClick={() => setPrevia(null)} fullWidth>
            Seguir editando
          </Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  )
}

export default GiftCardTypeDialog
