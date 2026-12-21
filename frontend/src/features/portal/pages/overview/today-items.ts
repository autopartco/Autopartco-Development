import type { Dashboard, StorePermission } from '../../api/types'
import { formatDays, type Tone } from '../../lib/labels'

export interface TodayItem {
  key: string
  /** Cifra que da tamaño a la tarea; sin cifra (p. ej. el plan) la columna queda vacía. */
  count?: number
  title: string
  detail: string
  tone: Tone
  to: string
  cta: string
}

/** Lo que pide acción hoy, de más a menos urgente. Solo lo que el servidor reporta y con cifra mayor que cero. */
export function todayItems(data: Dashboard, base: string, can: (permission: StorePermission) => boolean): TodayItem[] {
  const items: TodayItem[] = []
  if (data.subscriptionStatus === 'EXPIRED') {
    items.push({ key: 'plan', title: 'Suscripción vencida', detail: 'Renuévala para volver a crear y publicar productos.', tone: 'danger', to: `${base}/plan`, cta: 'Renovar plan' })
  } else if (data.daysRemaining !== null && data.daysRemaining !== undefined && data.daysRemaining <= 7) {
    items.push({ key: 'plan', title: `El plan vence en ${formatDays(data.daysRemaining)}`, detail: 'Renueva o elige un plan para no perder funciones.', tone: 'warning', to: `${base}/plan`, cta: 'Ver plan' })
  }
  if (can('ORDER_READ') && data.sales.pendingOrders > 0) {
    const count = data.sales.pendingOrders
    items.push({ key: 'pending', count, title: count === 1 ? 'Pedido por confirmar' : 'Pedidos por confirmar', detail: 'El comprador espera tu confirmación o cancelación.', tone: 'warning', to: `${base}/pedidos?estado=PENDING`, cta: 'Confirmar pedidos' })
  }
  if (can('ORDER_READ') && data.sales.preparingOrders > 0) {
    const count = data.sales.preparingOrders
    items.push({ key: 'preparing', count, title: count === 1 ? 'Pedido por despachar' : 'Pedidos por despachar', detail: 'Están en preparación: registra el envío cuando salgan.', tone: 'info', to: `${base}/pedidos?estado=PREPARING`, cta: 'Registrar envíos' })
  }
  if (can('PRODUCT_READ') && data.inventory && data.inventory.outOfStock > 0) {
    const count = data.inventory.outOfStock
    items.push({ key: 'out', count, title: count === 1 ? 'Publicación agotada' : 'Publicaciones agotadas', detail: 'No se pueden vender hasta que repongas existencias.', tone: 'danger', to: `${base}/inventario?stock=agotado`, cta: 'Reponer' })
  }
  if (can('PRODUCT_READ') && data.inventory && data.inventory.lowStock > 0) {
    const count = data.inventory.lowStock
    items.push({ key: 'low', count, title: count === 1 ? 'Publicación con stock bajo' : 'Publicaciones con stock bajo', detail: 'Quedan de 1 a 3 unidades.', tone: 'warning', to: `${base}/inventario?stock=bajo`, cta: 'Revisar stock' })
  }
  return items
}
