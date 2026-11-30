'use client'

// MUI Imports
import { useTheme } from '@mui/material/styles'
import Tooltip from '@mui/material/Tooltip'

// Third-party Imports
import PerfectScrollbar from 'react-perfect-scrollbar'

// Type Imports
import type { VerticalMenuContextProps } from '@menu/components/vertical-menu/Menu'

// Component Imports
import { Menu } from '@menu/vertical-menu'

// Hook Imports
import useVerticalNav from '@menu/hooks/useVerticalNav'
import { useUserRole } from '@/hooks/useUserRole'
import { usePendingCount } from '@/hooks/useBranchTransfers'
import { pendingReviewHint, replenishmentsHint, useCentralWarehouseAlerts } from '@/hooks/useCentralWarehouseAlerts'
import { toReceiveHint, useInventoryAlerts } from '@/hooks/useInventoryAlerts'
import { storeRequestsHint, useBranchRequestAlerts } from '@/hooks/useBranchRequestAlerts'
import { toShipHint, useOrdersAlerts } from '@/hooks/useOrdersAlerts'

// Component Imports
import CustomChip from '@core/components/mui/Chip'

// Styled Component Imports
import StyledVerticalNavExpandIcon from '@menu/styles/vertical/StyledVerticalNavExpandIcon'

// Style Imports
import menuItemStyles from '@core/styles/vertical/menuItemStyles'
import menuSectionStyles from '@core/styles/vertical/menuSectionStyles'
import { GenerateVerticalMenu } from '@/components/GenerateMenu'
import verticalMenuData from '@/data/navigation/verticalMenuData'

type RenderExpandIconProps = {
  open?: boolean
  transitionDuration?: VerticalMenuContextProps['transitionDuration']
}

type Props = {
  scrollMenu: (container: any, isPerfectScrollbar: boolean) => void
}

const RenderExpandIcon = ({ open, transitionDuration }: RenderExpandIconProps) => (
  <StyledVerticalNavExpandIcon open={open} transitionDuration={transitionDuration}>
    <i className='tabler-chevron-right' />
  </StyledVerticalNavExpandIcon>
)

const VerticalMenu = ({ scrollMenu }: Props) => {
  // Hooks
  const theme = useTheme()
  const verticalNavOptions = useVerticalNav()
  const { role, isAdminLike, isBillingOnly } = useUserRole()

  // Vars
  const { isBreakpointReached, transitionDuration } = verticalNavOptions

  const ScrollWrapper = isBreakpointReached ? 'div' : PerfectScrollbar

  // Avisos al lado del nombre del menu: solo lo que espera una accion de quien mira
  const { pendingReview, replenishmentRequestsPending, returnsToReceive } = useCentralWarehouseAlerts()
  const { toReceive } = useInventoryAlerts()
  const requests = useBranchRequestAlerts()

  // Los contadores de la sucursal: los mismos campos que usan sus chips
  const { data: contadores } = usePendingCount(undefined, !isAdminLike)

  const deLaSucursal = contadores || {
    toDispatch: 0,
    toReceive: 0,
    awaitingPickup: 0,
    pendingRefunds: 0,
    inTransit: 0,
    pendingReview: 0
  }

  const { toShip } = useOrdersAlerts()

  // El numero del menu es la SUMA de los chips que esa persona ve dentro de
  // Envios y pedidos: si adentro hay 1 aviso, 4 devoluciones y 2 faltantes,
  // afuera tiene que decir 7. Antes faltaban sumandos y no cerraba.
  //
  // Para la sucursal sale de pending-count sin sucursal (el back resuelve la
  // suya) y cada campo es exactamente el de su chip
  const porHacer = isAdminLike
    ? pendingReview + replenishmentRequestsPending + returnsToReceive
    : (deLaSucursal?.awaitingPayment ?? 0) +
      deLaSucursal.toDispatch +
      deLaSucursal.toReceive +
      deLaSucursal.awaitingPickup +
      deLaSucursal.pendingRefunds

  // Un aviso por menu. Todos en ambar: significan lo mismo —algo espera una
  // accion de quien mira— y el color de la marca cambia con la sucursal
  // elegida, asi que el chip se veria distinto segun donde estuviera parado
  const avisos: Record<string, { count: number; hint: string }> = {
    '/transfers': {
      count: porHacer,
      hint: isAdminLike
        ? pendingReview > 0
          ? pendingReviewHint(pendingReview)
          : replenishmentsHint(replenishmentRequestsPending)
        : toReceive > 0
          ? toReceiveHint(toReceive)
          : storeRequestsHint(requests)
    },

    // La sucursal arma su aviso aca; la central los atiende en Envios y pedidos
    '/replenishments': {
      count: isAdminLike ? 0 : replenishmentRequestsPending,
      hint: replenishmentsHint(replenishmentRequestsPending)
    },

    // Ventas en linea pagadas sin despachar. Va en el hijo, no en "Ventas": el
    // padre tambien tiene el POS y la facturacion, que no esperan nada
    '/sales/list/': { count: toShip, hint: toShipHint(toShip) }
  }

  const chipDe = (count: number, hint: string) => (
    <Tooltip title={hint} placement='right' arrow>
      <CustomChip label={count} size='small' round='true' variant='tonal' color='warning' />
    </Tooltip>
  )

  const conAviso = (item: any) => {
    const aviso = item.href ? avisos[item.href] : undefined

    if (!aviso || aviso.count === 0) return item

    return { ...item, suffix: chipDe(aviso.count, aviso.hint) }
  }

  // Los avisos van en el hijo (Ventas → Listar Ventas) y tambien en el padre:
  // con el submenu cerrado, que es como esta casi siempre, el del hijo no se ve.
  // El padre suma lo de sus hijos
  const menuData = verticalMenuData(role, isBillingOnly).map((item: any) => {
    if (!Array.isArray(item.children)) return conAviso(item)

    const deLosHijos = item.children
      .map((child: any) => (child.href ? avisos[child.href] : undefined))
      .filter((aviso: any) => aviso && aviso.count > 0)

    const total = deLosHijos.reduce((suma: number, aviso: any) => suma + aviso.count, 0)
    const children = item.children.map(conAviso)

    if (total === 0) return { ...item, children }

    return {
      ...item,
      children,
      suffix: chipDe(total, deLosHijos.map((aviso: any) => aviso.hint).join(' '))
    }
  })

  return (
    // eslint-disable-next-line lines-around-comment
    /* Custom scrollbar instead of browser scroll, remove if you want browser scroll only */
    <ScrollWrapper
      {...(isBreakpointReached
        ? {
            className: 'bs-full overflow-y-auto overflow-x-hidden',
            onScroll: container => scrollMenu(container, false)
          }
        : {
            options: { wheelPropagation: false, suppressScrollX: true },
            onScrollY: container => scrollMenu(container, true)
          })}
    >
      {/* Incase you also want to scroll NavHeader to scroll with Vertical Menu, remove NavHeader from above and paste it below this comment */}
      {/* Vertical Menu */}
      {/* <Menu
        popoutMenuOffset={{ mainAxis: 23 }}
        menuItemStyles={menuItemStyles(verticalNavOptions, theme)}
        renderExpandIcon={({ open }) => <RenderExpandIcon open={open} transitionDuration={transitionDuration} />}
        renderExpandedMenuItemIcon={{ icon: <i className='tabler-circle text-xs' /> }}
        menuSectionStyles={menuSectionStyles(verticalNavOptions, theme)}
      >
        <MenuItem href='/home' icon={<i className='tabler-smart-home' />}>
          Home
        </MenuItem>
        <MenuItem href='/about' icon={<i className='tabler-info-circle' />}>
          About
        </MenuItem>
      </Menu> */}
      <Menu
        popoutMenuOffset={{ mainAxis: 23 }}
        menuItemStyles={menuItemStyles(verticalNavOptions, theme)}
        renderExpandIcon={({ open }) => <RenderExpandIcon open={open} transitionDuration={transitionDuration} />}
        renderExpandedMenuItemIcon={{ icon: <i className='tabler-circle text-xs' /> }}
        menuSectionStyles={menuSectionStyles(verticalNavOptions, theme)}
      >
        <GenerateVerticalMenu menuData={menuData} />
      </Menu>
    </ScrollWrapper>
  )
}

export default VerticalMenu
