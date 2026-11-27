// Type Imports
import type { VerticalMenuDataType } from '@/types/menuTypes'
import type { Role } from '@/types/api/auth'
import { filterMenuByRole } from '@/utils/menuPermissions'

const getFullMenuData = (): VerticalMenuDataType[] => [
  // PRINCIPAL
  {
    isSection: true,
    label: 'PRINCIPAL'
  },
  {
    label: 'Inicio',
    icon: 'tabler-dashboard',
    href: '/home'
  },

  // ADMINISTRACIÓN
  {
    isSection: true,
    label: 'ADMINISTRACIÓN'
  },
  {
    label: 'Usuarios',
    icon: 'tabler-users-group',
    href: '/users/list'
  },
  {
    label: 'Sucursales',
    icon: 'tabler-building-store',
    href: '/branches/list'
  },

  // VENTAS
  {
    isSection: true,
    label: 'VENTAS'
  },
  {
    label: 'Ventas',
    icon: 'tabler-shopping-cart',
    children: [
      {
        label: 'Listar Ventas',
        icon: 'tabler-list',
        href: '/sales/list/'
      },
      {
        label: 'Venta en Tienda',
        icon: 'tabler-list',
        href: '/sales/instore/'
      },
      {
        label: 'Caja',
        icon: 'tabler-cash-register',
        href: '/cash'
      },

      // Las cajas propias del cajero o encargado. 'Caja' (arriba) es el
      // historial de toda la sucursal y es de A/S/M; esta es "las mias",
      // asi que el admin no la ve (el back responde con las suyas, que no tiene)
      {
        label: 'Mis cajas',
        icon: 'tabler-wallet',
        href: '/cash/mine'
      }
    ]
  },
  {
    label: 'SIAT',
    icon: 'tabler-file-invoice',
    children: [
      {
        label: 'Facturación Online',
        icon: 'tabler-receipt',
        href: '/siat/facturacion/'
      },
      {
        label: 'Eventos Significativos',
        icon: 'tabler-alert-triangle',
        href: '/siat/eventos/'
      },
      {
        label: 'Paquetes Contingencia',
        icon: 'tabler-package',
        href: '/siat/paquetes/'
      },
      {
        label: 'Códigos CAFC',
        icon: 'tabler-shield-lock',
        href: '/siat/cafc/'
      }
    ]
  },

  // INVENTARIO
  {
    isSection: true,
    label: 'INVENTARIO'
  },

  // Stock y movimientos de mercaderia: sin cliente ni plata
  {
    label: 'Bodega Central',
    icon: 'tabler-building-warehouse',
    href: '/central-warehouse'
  },
  {
    label: 'Stock de Sucursales',
    icon: 'tabler-building-store',
    href: '/branch-stock'
  },
  {
    label: 'Inventario',
    icon: 'tabler-package-import',
    href: '/receptions'
  },

  // La tienda pide a la central y la central atiende. Lo que llega se recibe en Inventario
  {
    label: 'Reposiciones',
    icon: 'tabler-clipboard-list',
    href: '/replenishments'
  },

  // PEDIDOS ENTRE SUCURSALES: de tienda a tienda, con cliente (y a veces anticipo)
  {
    isSection: true,
    label: 'PEDIDOS ENTRE SUCURSALES'
  },
  {
    label: 'Pedidos',
    icon: 'tabler-arrows-exchange',
    href: '/branch-requests'
  },

  // Vista unica de traslados (doc 15 §6): los tres tipos juntos, la misma
  // pantalla para todos los roles. OCULTA del menu a proposito mientras se
  // decide que pestañas se consolidan en ella; la pantalla existe y funciona
  // entrando por /transfers. Para mostrarla, descomentar esto:
  //
  // {
  //   label: 'Traslados',
  //   icon: 'tabler-route',
  //   href: '/transfers'
  // },
  {
    label: 'Plazos de Pedidos',
    icon: 'tabler-calendar-clock',
    href: '/settings'
  },

  // CATÁLOGO
  {
    isSection: true,
    label: 'CATÁLOGO'
  },
  {
    label: 'Productos',
    icon: 'tabler-package',
    children: [
      {
        label: 'Crear Productos',
        icon: 'tabler-plus',
        href: '/products/add'
      },
      {
        label: 'Listar Productos',
        icon: 'tabler-list',
        href: '/products/list'
      }
    ]
  },
  {
    label: 'Categorías',
    icon: 'tabler-category',
    children: [
      {
        label: 'Crear/Listar Categorías',
        icon: 'tabler-plus',
        href: '/category/'
      }
    ]
  },
  {
    label: 'Descuentos',
    icon: 'tabler-discount',
    children: [
      {
        label: 'Lista de Descuentos',
        icon: 'tabler-list',
        href: '/discounts/list/'
      }
    ]
  },
  {
    label: 'Outfits',
    icon: 'tabler-shirt',
    children: [
      {
        label: 'Lista de Outfits',
        icon: 'tabler-list',
        href: '/outfits/list/'
      }
    ]
  },

  // CONTENIDO
  {
    isSection: true,
    label: 'CONTENIDO'
  },
  {
    label: 'Sliders',
    icon: 'tabler-photo',
    children: [
      {
        label: 'Crear/Listar Sliders',
        icon: 'tabler-plus',
        href: '/sliders/list/'
      }
    ]
  },
  {
    label: 'Anuncios',
    icon: 'tabler-notification',
    href: '/advertisement/'
  },
  {
    label: 'Banners',
    icon: 'tabler-video',
    href: '/banners/'
  },

  // CLIENTES
  {
    isSection: true,
    label: 'CLIENTES'
  },
  {
    label: 'Clientes',
    icon: 'tabler-users',
    children: [
      {
        label: 'Listar Clientes',
        icon: 'tabler-list',
        href: '/customers/list'
      }
    ]
  }
]

// Función que recibe el rol como parámetro
const verticalMenuData = (userRole?: Role | null, isBillingOnly = false): VerticalMenuDataType[] => {
  const fullMenu = getFullMenuData()

  // Filtrar el menú basado en el rol y en el tipo de sucursal
  return filterMenuByRole(fullMenu, null, userRole, isBillingOnly)
}

export default verticalMenuData

// Exportar también el menú completo para casos especiales
export { getFullMenuData }
