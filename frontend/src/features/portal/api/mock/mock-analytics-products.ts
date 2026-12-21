import type { AbcClass, ProductAction, ProductInsight, XyzClass } from '../analytics-types'
import { addDays, daysBetween, hashOf, today, MOCK_DEFAULT_MIN_STOCK, type MockDataset } from './mock-analytics-data'
import { inRange, round } from './mock-analytics-common'

/** Coeficiente de variación de las unidades semanales: baja = demanda estable. */
function xyzOf(weekly: number[]): XyzClass | null {
  const total = weekly.reduce((sum, value) => sum + value, 0)
  if (total === 0 || weekly.filter((value) => value > 0).length < 4) return null
  const mean = total / weekly.length
  const variance = weekly.reduce((sum, value) => sum + (value - mean) ** 2, 0) / weekly.length
  const cv = Math.sqrt(variance) / mean
  return cv < 0.5 ? 'X' : cv < 1 ? 'Y' : 'Z'
}

export const PRODUCT_WINDOW_DAYS = 90

export function productInsights(data: MockDataset, branchId?: string): ProductInsight[] {
  const end = today()
  const from = addDays(end, -(PRODUCT_WINDOW_DAYS - 1))
  const orders = inRange(data.orders, from, end, branchId).filter((order) => !order.cancelled)
  const weekIndex = (day: Date) => Math.min(12, Math.floor(daysBetween(from, day) / 7))
  const sales = new Map<string, { revenue: number; units: number; weekly: number[] }>()
  for (const order of orders) {
    for (const line of order.lines) {
      const entry = sales.get(line.productId) ?? { revenue: 0, units: 0, weekly: Array<number>(13).fill(0) }
      entry.revenue += line.revenue
      entry.units += line.units
      entry.weekly[weekIndex(order.day)] = (entry.weekly[weekIndex(order.day)] ?? 0) + line.units
      sales.set(line.productId, entry)
    }
  }

  const items = data.catalog
    .map((item) => ({ item, rows: item.rows.filter((row) => !branchId || row.branchId === branchId), sale: sales.get(item.productId) }))
    .filter((entry) => entry.rows.length > 0)
    .toSorted((a, b) => (b.sale?.revenue ?? 0) - (a.sale?.revenue ?? 0))
  const totalRevenue = items.reduce((sum, entry) => sum + (entry.sale?.revenue ?? 0), 0)

  let cumulative = 0
  return items.map(({ item, rows, sale }) => {
    const revenue = sale?.revenue ?? 0
    cumulative += revenue
    const share = totalRevenue ? cumulative / totalRevenue : 1
    const abcClass: AbcClass = revenue === 0 ? 'C' : share <= 0.8 ? 'A' : share <= 0.95 ? 'B' : 'C'
    const units = sale?.units ?? 0
    const stock = rows.reduce((sum, row) => sum + row.quantity, 0)
    const avgDailyUnits = round(units / PRODUCT_WINDOW_DAYS, 2)
    const coverageDays = avgDailyUnits > 0 ? Math.round(stock / avgDailyUnits) : null
    const currentMinStock = Math.max(...rows.map((row) => row.minStock ?? MOCK_DEFAULT_MIN_STOCK))
    // El mock no guarda la fecha de alta: la antigüedad sale del id del producto (60 a 360 días).
    const ageDays = 60 + (hashOf(item.productId) % 300)
    const weeklyUnits = sale?.weekly ?? []
    const meanWeekly = weeklyUnits.reduce((sum, value) => sum + value, 0) / 13
    const sdWeekly = Math.sqrt(weeklyUnits.reduce((sum, value) => sum + (value - meanWeekly) ** 2, 0) / 13)
    let action: ProductAction = 'MAINTAIN'
    if (units === 0 && stock > 0) action = ageDays > 180 ? 'LIQUIDATE' : 'NO_MOVEMENT'
    else if (abcClass === 'A' && units > 0 && (stock === 0 || (coverageDays !== null && coverageDays < 14))) action = 'PROTECT_STOCK'
    else if (abcClass === 'C' && coverageDays !== null && coverageDays > 120) action = 'REVIEW_PRICE'
    return {
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      revenue,
      units,
      abcClass,
      xyzClass: sale ? xyzOf(sale.weekly) : null,
      stock,
      avgDailyUnits,
      coverageDays,
      currentMinStock,
      suggestedMinStock: avgDailyUnits > 0 ? Math.max(1, Math.ceil(avgDailyUnits * 7 + (abcClass === 'A' ? 1.65 : 1.28) * sdWeekly)) : null,
      action,
    }
  })
}
