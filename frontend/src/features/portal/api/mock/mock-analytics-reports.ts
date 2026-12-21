import type { AssociationReport, TrafficSource, VisibilityReport } from '../analytics-types'
import { addDays, daysBetween, hashOf, prng, ymd, type MockDataset } from './mock-analytics-data'
import { round } from './mock-analytics-common'

const VISIBILITY_SOURCES: [TrafficSource, number][] = [
  ['WHATSAPP', 0.34],
  ['GOOGLE', 0.22],
  ['INTERNAL', 0.18],
  ['DIRECT', 0.1],
  ['FACEBOOK', 0.07],
  ['CHATGPT', 0.04],
  ['TIKTOK', 0.03],
  ['OTHER', 0.02],
]

/** Visitas simuladas y deterministas por día (datos de demostración del modo `mock`). */
export function visibilityOf(dataset: MockDataset, storeId: string, from: Date, to: Date): VisibilityReport {
  const days = daysBetween(from, to) + 1
  const daily: VisibilityReport['daily'] = []
  for (let index = 0; index < days; index += 1) {
    const day = addDays(from, index)
    const rand = prng(hashOf(`${storeId}:${ymd(day)}`))
    daily.push({ day: ymd(day), profileViews: Math.round(rand() * 14), productViews: Math.round(10 + rand() * 45), whatsappClicks: 0 })
  }
  const profileViews = daily.reduce((sum, row) => sum + row.profileViews, 0)
  const productViews = daily.reduce((sum, row) => sum + row.productViews, 0)
  const views = profileViews + productViews
  const shares = Math.round(views * 0.03)
  const bySource = VISIBILITY_SOURCES.map(([source, weight]) => ({
    source,
    views: Math.round(views * weight),
    visitors: Math.round(views * weight * 0.7),
    whatsappClicks: 0,
    shares: source === 'INTERNAL' || source === 'DIRECT' || source === 'GOOGLE' || source === 'CHATGPT' || source === 'OTHER' ? 0 : Math.round(shares * weight * 2),
  }))
  const rand = prng(hashOf(`${storeId}:top`))
  const topProducts = dataset.catalog
    .slice(0, 8)
    .map((item) => {
      const itemViews = Math.round(productViews * (0.04 + rand() * 0.12))
      return { productId: item.productId, name: item.name, views: itemViews, visitors: Math.round(itemViews * 0.72), shares: Math.round(itemViews * 0.04), whatsappClicks: 0 }
    })
    .toSorted((a, b) => b.views - a.views)
  return {
    from: ymd(from),
    to: ymd(to),
    profileViews,
    profileVisitors: Math.round(profileViews * 0.75),
    productViews,
    productVisitors: Math.round(productViews * 0.7),
    shares,
    bySource,
    topProducts,
    daily,
    byBranch: [],
    whatsappClicks: 0,
    directionsClicks: 0,
    serviceViews: 0,
    topServices: [],
    bookings: { requested: 0, confirmed: 0, completed: 0, noShow: 0 },
  }
}

/** Pares a partir de los pedidos simulados (soporte, confianza y lift reales sobre el historial sintético). */
export function associationsOf(dataset: MockDataset): AssociationReport {
  const orders = dataset.orders.filter((order) => !order.cancelled && order.lines.length > 1)
  if (orders.length < 10) return { computedAt: null, source: null, pairs: [], suggestedCombo: null }
  const all = dataset.orders.filter((order) => !order.cancelled)
  const names = new Map(dataset.catalog.map((item) => [item.productId, item.name]))
  const single = new Map<string, number>()
  for (const order of all) for (const line of order.lines) single.set(line.productId, (single.get(line.productId) ?? 0) + 1)
  const together = new Map<string, number>()
  for (const order of orders) {
    const ids = order.lines.map((line) => line.productId).toSorted()
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) together.set(`${ids[i]}|${ids[j]}`, (together.get(`${ids[i]}|${ids[j]}`) ?? 0) + 1)
    }
  }
  const total = all.length
  const pairs = [...together.entries()]
    .filter(([, count]) => count >= 3)
    .map(([key, count]) => {
      const [a = '', b = ''] = key.split('|')
      const countA = single.get(a) ?? 1
      const countB = single.get(b) ?? 1
      return {
        antecedent: { productId: a, name: names.get(a) ?? 'Producto' },
        consequent: { productId: b, name: names.get(b) ?? 'Producto' },
        support: round(count / total, 3),
        confidence: round(count / countA, 2),
        lift: round(count / total / ((countA / total) * (countB / total)), 2),
        orders: count,
      }
    })
    .filter((pair) => pair.lift > 1)
    .toSorted((x, y) => y.lift - x.lift || y.orders - x.orders)
    .slice(0, 10)
  const top = pairs[0]
  const night = new Date()
  night.setHours(3, 0, 0, 0)
  return {
    computedAt: night.toISOString(),
    source: 'ORDERS',
    pairs,
    suggestedCombo: top
      ? {
          productIds: [top.antecedent.productId, top.consequent.productId],
          names: [top.antecedent.name, top.consequent.name],
          reason: `Se compraron juntos en ${top.orders} pedidos y la probabilidad de llevarlos juntos es ${top.lift.toString().replace('.', ',')} veces la normal.`,
        }
      : null,
  }
}
