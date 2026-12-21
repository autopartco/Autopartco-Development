import { useMemo, type ComponentType } from 'react'
import { ClipboardListIcon, PackageIcon, PlusIcon, ZapIcon, type LucideProps } from 'lucide-react'
import { useAsync } from '@/lib/use-async'
import { MIN_SERVER_QUERY, PaletteDialog, type Group, type PaletteConfig, type PaletteItem } from '@/components/common/command-palette'
import { getOrderService } from '../api/order-service'
import { getProductService } from '../api/product-service'
import type { StorePermission } from '../api/types'
import { usePortal } from '../context'
import { canOpenSection, PORTAL_NAV_GROUPS } from '../lib/sections'

export { CommandPaletteButton, PaletteDialog, type PaletteConfig, type PaletteItem, type PaletteSource } from '@/components/common/command-palette'

const PORTAL_GROUP_ORDER: Group[] = ['Acciones', 'Secciones', 'Productos', 'Pedidos']
const PORTAL_GROUP_LIMIT: Record<Group, number> = { Acciones: 5, Secciones: 8, Productos: 6, Pedidos: 6 }

/**
 * Elementos de la paleta del portal. Secciones y acciones no piden nada; productos y pedidos se piden solo al escribir
 * 2 caracteres o más, con la misma clave (y caché) que las pantallas «Productos» y «Pedidos»: si ya se visitaron, la
 * búsqueda es inmediata. Los endpoints del portal no filtran por texto (`?q=`), así que la coincidencia se calcula aquí.
 */
function usePaletteItems(query: string): { items: PaletteItem[]; loading: boolean; failed: boolean } {
  const { storeId, can } = usePortal()
  const searching = query.trim().length >= MIN_SERVER_QUERY
  const productsOn = searching && can('PRODUCT_READ')
  const ordersOn = searching && can('ORDER_READ')
  // Misma clave y llamada que `useStoreQuery('products')` y `useStoreQuery('orders:all')` de esas pantallas.
  const products = useAsync(productsOn ? `portal:${storeId}:products` : `portal:${storeId}:palette-idle`, async () =>
    productsOn ? (await getProductService()).list(storeId) : [],
  )
  const orders = useAsync(ordersOn ? `portal:${storeId}:orders:all` : `portal:${storeId}:palette-idle`, async () =>
    ordersOn ? (await getOrderService()).list(storeId, { branchId: undefined }) : [],
  )

  const items = useMemo(() => {
    const list: PaletteItem[] = []
    const action = (id: string, label: string, to: string, permission: StorePermission, icon: ComponentType<LucideProps>, extra = '') => {
      if (can(permission)) list.push({ id, group: 'Acciones', label, to, icon, search: `${label} ${extra}` })
    }
    action('nuevo-producto', 'Nuevo producto', 'productos/nuevo', 'PRODUCT_CREATE', PlusIcon, 'agregar crear publicar')
    action('pedidos-pendientes', 'Ver pedidos pendientes', 'pedidos?estado=PENDING', 'ORDER_READ', ClipboardListIcon, 'atender confirmar')
    action('stock-bajo', 'Ver productos con stock bajo', 'inventario?stock=bajo', 'PRODUCT_READ', ZapIcon, 'reponer inventario')
    action('agotados', 'Ver productos agotados', 'inventario?stock=agotado', 'PRODUCT_READ', PackageIcon, 'reponer inventario sin stock')

    for (const group of PORTAL_NAV_GROUPS) {
      for (const section of group.items) {
        if (canOpenSection(can, section)) {
          list.push({ id: `seccion-${section.to}`, group: 'Secciones', label: section.label, hint: group.label, to: section.to, icon: section.icon, search: `${section.label} ${section.keywords ?? ''}` })
        }
      }
    }

    const seen = new Set<string>()
    for (const product of products.data ?? []) {
      if (seen.has(product.id)) continue
      seen.add(product.id)
      list.push({
        id: `producto-${product.id}`,
        group: 'Productos',
        label: product.name,
        hint: [product.sku, product.partNumber].filter(Boolean).join(' · ') || undefined,
        to: `productos/${encodeURIComponent(product.id)}`,
        icon: PackageIcon,
        search: `${product.name} ${product.sku ?? ''} ${product.partNumber ?? ''}`,
      })
    }
    for (const order of orders.data ?? []) {
      list.push({
        id: `pedido-${order.saleId}`,
        group: 'Pedidos',
        label: `Pedido #${order.orderNumber}`,
        hint: order.customerName ?? undefined,
        to: `pedidos/${encodeURIComponent(order.saleId)}`,
        icon: ClipboardListIcon,
        search: `pedido ${order.orderNumber} ${order.customerName ?? ''}`,
      })
    }
    return list
  }, [can, products.data, orders.data])

  return {
    items,
    loading: (productsOn && products.status === 'loading') || (ordersOn && orders.status === 'loading'),
    failed: (productsOn && products.status === 'error') || (ordersOn && orders.status === 'error'),
  }
}

/** Paleta de comandos del portal: salta a secciones, productos y pedidos o lanza acciones rápidas. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { storeId } = usePortal()
  const config = useMemo<PaletteConfig>(
    () => ({
      useSource: usePaletteItems,
      groupOrder: PORTAL_GROUP_ORDER,
      groupLimit: PORTAL_GROUP_LIMIT,
      browseGroups: ['Acciones', 'Secciones'],
      resolve: (to) => `/portal/${encodeURIComponent(storeId)}/${to}`,
      inputLabel: 'Buscar secciones, productos y pedidos',
      placeholder: 'Busca una sección, un producto o un pedido…',
      description: 'Escribe para buscar secciones, productos y pedidos. Usa las flechas y Enter.',
      loadingText: 'Cargando productos y pedidos…',
      failedText: 'No pudimos cargar productos o pedidos; las secciones sí funcionan.',
      emptyHint: 'Prueba con otra palabra o el número de pedido.',
    }),
    [storeId],
  )
  return <PaletteDialog open={open} onOpenChange={onOpenChange} config={config} />
}
