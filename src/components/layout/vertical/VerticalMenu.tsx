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
import { pendingReviewHint, replenishmentsHint, useCentralWarehouseAlerts } from '@/hooks/useCentralWarehouseAlerts'
import { toReceiveHint, useInventoryAlerts } from '@/hooks/useInventoryAlerts'
import { requestsReviewHint, storeRequestsHint, useBranchRequestAlerts } from '@/hooks/useBranchRequestAlerts'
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
  const { role, isBillingOnly } = useUserRole()

  // Vars
  const { isBreakpointReached, transitionDuration } = verticalNavOptions

  const ScrollWrapper = isBreakpointReached ? 'div' : PerfectScrollbar

  // Avisos al lado del nombre del menu: solo lo que espera una accion de quien mira
  const { pendingReview, replenishmentsPending } = useCentralWarehouseAlerts()
  const { toReceive } = useInventoryAlerts()
  const requests = useBranchRequestAlerts()
  const { toShip } = useOrdersAlerts()

  // Un aviso por menu. Todos en ambar: significan lo mismo —algo espera una
  // accion del admin— y el color de la marca cambia con la sucursal elegida,
  // asi que el chip se veria distinto segun donde estuviera parado.
  const avisos: Record<string, { count: number; hint: string }> = {
    '/central-warehouse': { count: pendingReview, hint: pendingReviewHint(pendingReview) },
    '/replenishments': { count: replenishmentsPending, hint: replenishmentsHint(replenishmentsPending) },
    '/receptions': { count: toReceive, hint: toReceiveHint(toReceive) },
    '/branch-requests': {
      count: requests.total,
      hint: requests.pendingReview > 0 ? requestsReviewHint(requests.pendingReview) : storeRequestsHint(requests)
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
