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

  // Los plazos del negocio (retiro de un pedido, correccion de una venta) y
  // las gift cards. Si se renombra, hay que renombrarlo tambien en
  // menuPermissions: ahi el filtro va por el texto de la etiqueta
  {
    label: 'Configuraciones',
    icon: 'tabler-settings',
    href: '/settings'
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

  /* Las gift cards se venden en el mostrador y se usan como parte del pago de
     una venta: su lugar es Ventas, no Inventario (no son mercaderia) */
  {
    label: 'Gift cards',
    icon: 'tabler-gift',
    href: '/gift-cards'
  },

  // El catalogo que decide que se puede vender: sin un tipo activo no se
  // vende ninguna gift card. Solo A/S lo editan (ver menuPermissions)
  {
    label: 'Tipos de gift card',
    icon: 'tabler-cards',
    href: '/gift-card-types'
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
    label: 'Mi stock',
    icon: 'tabler-package-import',
    href: '/receptions'
  },

  // Donde la sucursal avisa a la central que le falta algo. Solo la sucursal:
  // la central atiende los avisos desde Envios y pedidos (ver menuPermissions)
  {
    label: 'Avisos de reposición',
    icon: 'tabler-clipboard-list',
    href: '/replenishments'
  },

  // La vista unica (doc 15 §6): los tres tipos juntos, la misma pantalla para
  // todos los roles. Reemplazo a los listados que estaban repartidos en Bodega
  // Central (Envios, Devoluciones), Mi stock (Reposiciones de la central),
  // Avisos (Historial) y al menu entero de Pedidos entre sucursales
  {
    label: 'Envíos y pedidos',
    icon: 'tabler-route',
    href: '/transfers'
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
