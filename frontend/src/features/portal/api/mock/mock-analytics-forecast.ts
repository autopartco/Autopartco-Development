import type { Forecast, ForecastWeek } from '../analytics-types'
import { addDays, daysBetween, startOfWeek, today, ymd, type MockDataset } from './mock-analytics-data'

const REQUIRED_WEEKS = 8
const FORECAST_WEEKS = 5

export function forecastOf(data: MockDataset, branchId?: string): Forecast {
  const orders = data.orders.filter((order) => !order.cancelled && (!branchId || order.branchId === branchId))
  const first = orders[0]?.day
  const thisWeek = startOfWeek(today())
  const weeksAvailable = first ? Math.max(0, Math.floor(daysBetween(first, thisWeek) / 7)) : 0
  const base = { weeksAvailable, weeksRequired: REQUIRED_WEEKS, method: 'Promedio móvil de 8 semanas con tendencia' }
  if (weeksAvailable < REQUIRED_WEEKS) return { ...base, status: 'INSUFFICIENT_HISTORY', nextMonth: null, weekly: [], topProducts: [] }

  const history = Math.min(26, weeksAvailable)
  const revenueByWeek = new Map<string, number>()
  const unitsByProduct = new Map<string, { units: number; revenue: number }>()
  const recentFrom = addDays(thisWeek, -7 * REQUIRED_WEEKS)
  for (const order of orders) {
    const key = ymd(startOfWeek(order.day))
    const revenue = order.lines.reduce((sum, line) => sum + line.revenue, 0)
    revenueByWeek.set(key, (revenueByWeek.get(key) ?? 0) + revenue)
    if (order.day >= recentFrom && order.day < thisWeek) {
      for (const line of order.lines) {
        const entry = unitsByProduct.get(line.productId) ?? { units: 0, revenue: 0 }
        entry.units += line.units
        entry.revenue += line.revenue
        unitsByProduct.set(line.productId, entry)
      }
    }
  }

  const weekly: ForecastWeek[] = []
  for (let back = history; back >= 1; back -= 1) {
    const start = addDays(thisWeek, -7 * back)
    weekly.push({ weekStart: ymd(start), actual: revenueByWeek.get(ymd(start)) ?? 0, forecast: null, low: null, high: null })
  }
  const recent = weekly.slice(-REQUIRED_WEEKS).map((week) => week.actual ?? 0)
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1)
  const level = mean(recent)
  const slope = (mean(recent.slice(-4)) - mean(recent.slice(0, 4))) / 4
  const deviation = Math.sqrt(mean(recent.map((value) => (value - level) ** 2)))
  const projected: ForecastWeek[] = []
  for (let step = 1; step <= FORECAST_WEEKS; step += 1) {
    const expected = Math.max(0, level + slope * (step + 1.5) * 0.6)
    const spread = 1.28 * deviation * Math.sqrt(1 + step * 0.15)
    projected.push({
      weekStart: ymd(addDays(thisWeek, 7 * (step - 1))),
      actual: null,
      forecast: Math.round(expected),
      low: Math.round(Math.max(0, expected - spread)),
      high: Math.round(expected + spread),
    })
  }

  const now = new Date()
  const target = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  const daysInMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  const perWeek = (key: 'forecast' | 'low' | 'high') => mean(projected.map((week) => week[key] ?? 0))
  const monthFactor = daysInMonth / 7
  const expected = Math.round(perWeek('forecast') * monthFactor)

  const baseline = (mean(recent) || 1) * monthFactor
  const scale = expected / baseline
  const topProducts = [...unitsByProduct.entries()]
    .map(([productId, entry]) => ({
      productId,
      name: data.catalog.find((item) => item.productId === productId)?.name ?? 'Producto',
      expectedUnits: Math.max(1, Math.round((entry.units / REQUIRED_WEEKS) * monthFactor * scale)),
      expectedRevenue: Math.round((entry.revenue / REQUIRED_WEEKS) * monthFactor * scale),
    }))
    .toSorted((a, b) => b.expectedRevenue - a.expectedRevenue)
    .slice(0, 5)

  return {
    ...base,
    status: 'OK',
    nextMonth: {
      month: `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`,
      expected,
      low: Math.round(perWeek('low') * monthFactor),
      high: Math.round(perWeek('high') * monthFactor),
    },
    weekly: [...weekly, ...projected],
    topProducts,
  }
}
