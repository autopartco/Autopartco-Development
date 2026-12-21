import type { AnalyticsService } from '../analytics-service'
import type { BranchBreakdown, SegmentSummary, SeriesPoint, StoreCustomer } from '../analytics-types'
import {
  addDays,
  datasetFor,
  daysBetween,
  parseYmd,
  segmentOf,
  SEGMENT_WINDOW_DAYS,
  today,
  ymd,
  type MockOrder,
} from './mock-analytics-data'
import {
  SEGMENT_LABELS,
  SEGMENT_ORDER,
  bucketStart,
  guard,
  inRange,
  invalidRange,
  nextBucket,
  totalsOf,
} from './mock-analytics-common'
import { forecastOf } from './mock-analytics-forecast'
import { PRODUCT_WINDOW_DAYS, productInsights } from './mock-analytics-products'
import { associationsOf, visibilityOf } from './mock-analytics-reports'
import { getStore, requirePermission, simulateNetwork } from './mock-state'

export { SEGMENT_LABELS, SEGMENT_ORDER }

/** Reportes simulados con el mismo contrato que el servidor: permiso, capability, rango válido y estados vacíos. */
export function createMockAnalyticsService(): AnalyticsService {
  return {
    async report(storeId, query) {
      await simulateNetwork(550)
      const store = guard(storeId)
      const from = parseYmd(query.from)
      const to = parseYmd(query.to)
      if (!from || !to || to < from || daysBetween(from, to) + 1 > 366) throw invalidRange()
      const data = datasetFor(store)
      const length = daysBetween(from, to) + 1
      const current = inRange(data.orders, from, to, query.branchId)
      const previousTo = addDays(from, -1)
      const previous = inRange(data.orders, addDays(previousTo, -(length - 1)), previousTo, query.branchId)

      const series: SeriesPoint[] = []
      const index = new Map<string, SeriesPoint>()
      for (let start = bucketStart(from, query.granularity); start <= to; start = nextBucket(start, query.granularity)) {
        const point = { periodStart: ymd(start), revenue: 0, orders: 0, units: 0 }
        series.push(point)
        index.set(point.periodStart, point)
      }
      const active = current.filter((order) => !order.cancelled)
      for (const order of active) {
        const point = index.get(ymd(bucketStart(order.day, query.granularity)))
        if (!point) continue
        point.orders += 1
        for (const line of order.lines) {
          point.revenue += line.revenue
          point.units += line.units
        }
      }

      const byBranch: BranchBreakdown[] = store.branches
        .filter((branch) => !query.branchId || branch.id === query.branchId)
        .map((branch) => {
          const own = active.filter((order) => order.branchId === branch.id)
          const lines = own.flatMap((order) => order.lines)
          return {
            branchId: branch.id,
            branchName: branch.name,
            revenue: lines.reduce((sum, line) => sum + line.revenue, 0),
            orders: own.length,
            units: lines.reduce((sum, line) => sum + line.units, 0),
          }
        })

      const perProduct = new Map<string, { revenue: number; units: number }>()
      for (const line of active.flatMap((order) => order.lines)) {
        const entry = perProduct.get(line.productId) ?? { revenue: 0, units: 0 }
        entry.revenue += line.revenue
        entry.units += line.units
        perProduct.set(line.productId, entry)
      }
      const catalog = new Map(data.catalog.map((item) => [item.productId, item]))
      const perCategory = new Map<string, { categoryCode: string; revenue: number; units: number }>()
      for (const [productId, entry] of perProduct) {
        const item = catalog.get(productId)
        if (!item) continue
        const category = perCategory.get(item.categoryId) ?? { categoryCode: item.categoryCode, revenue: 0, units: 0 }
        category.revenue += entry.revenue
        category.units += entry.units
        perCategory.set(item.categoryId, category)
      }

      return {
        from: query.from,
        to: query.to,
        granularity: query.granularity,
        totals: totalsOf(current),
        previous: totalsOf(previous),
        series,
        byBranch,
        byCategory: [...perCategory.entries()]
          .map(([categoryId, entry]) => ({ categoryId, ...entry }))
          .toSorted((a, b) => b.revenue - a.revenue),
        topProducts: [...perProduct.entries()]
          .map(([productId, entry]) => ({
            productId,
            name: catalog.get(productId)?.name ?? 'Producto',
            sku: catalog.get(productId)?.sku ?? null,
            ...entry,
          }))
          .toSorted((a, b) => b.revenue - a.revenue)
          .slice(0, 10),
      }
    },

    async customers(storeId, segment) {
      await simulateNetwork(500)
      const store = guard(storeId)
      const data = datasetFor(store)
      const end = today()
      const since = addDays(end, -(SEGMENT_WINDOW_DAYS - 1))
      const people = new Map(data.people.map((person) => [person.personId, person]))
      const perPerson = new Map<string, MockOrder[]>()
      for (const order of data.orders) {
        if (order.cancelled || order.day < since) continue
        perPerson.set(order.personId, [...(perPerson.get(order.personId) ?? []), order])
      }
      const customers: StoreCustomer[] = [...perPerson.entries()].map(([personId, orders]) => {
        const revenue = orders.reduce((sum, order) => sum + order.lines.reduce((inner, line) => inner + line.revenue, 0), 0)
        const first = orders[0]!
        const last = orders[orders.length - 1]!
        const daysSinceLastOrder = daysBetween(last.day, end)
        return {
          personId,
          name: people.get(personId)?.name ?? 'Cliente',
          orders: orders.length,
          revenue,
          averageTicket: Math.round(revenue / orders.length),
          firstOrderAt: first.at,
          lastOrderAt: last.at,
          daysSinceLastOrder,
          segment: segmentOf(orders.length, daysBetween(first.day, end), daysSinceLastOrder),
        }
      })
      const segments: SegmentSummary[] = SEGMENT_ORDER.map((code) => {
        const own = customers.filter((customer) => customer.segment === code)
        return { code, label: SEGMENT_LABELS[code], customers: own.length, revenue: own.reduce((sum, customer) => sum + customer.revenue, 0) }
      })
      return {
        asOf: ymd(end),
        windowDays: SEGMENT_WINDOW_DAYS,
        segments,
        customers: customers.filter((customer) => !segment || customer.segment === segment).toSorted((a, b) => b.revenue - a.revenue),
      }
    },

    async products(storeId, branchId) {
      await simulateNetwork(500)
      const store = guard(storeId)
      return { windowDays: PRODUCT_WINDOW_DAYS, products: productInsights(datasetFor(store), branchId) }
    },

    async forecast(storeId, branchId) {
      await simulateNetwork(500)
      const store = guard(storeId)
      return forecastOf(datasetFor(store), branchId)
    },

    async associations(storeId) {
      await simulateNetwork(500)
      const store = guard(storeId)
      return associationsOf(datasetFor(store))
    },

    // Los modelos se entrenan con datos reales del servidor: el modo mock no inventa predicciones y responde como un
    // almacén sin lote calculado.
    async demandForecast(storeId) {
      await simulateNetwork(400)
      guard(storeId)
      return { modelVersion: null, algorithm: null, generatedAt: null, horizonDays: 28, items: [] }
    },

    async stockoutRisk(storeId) {
      await simulateNetwork(400)
      guard(storeId)
      return { modelVersion: null, algorithm: null, generatedAt: null, horizonDays: 14, minProbability: 0.05, baseRate: null, items: [] }
    },

    async visibility(storeId, range) {
      await simulateNetwork(450)
      // Como el servidor: solo `ANALYTICS_READ`, sin la capability del plan.
      const store = getStore(storeId)
      requirePermission(store, 'ANALYTICS_READ')
      const from = parseYmd(range.from)
      const to = parseYmd(range.to)
      if (!from || !to || to < from || daysBetween(from, to) + 1 > 366) throw invalidRange()
      return visibilityOf(datasetFor(store), store.summary.storeId, from, to)
    },
  }
}
