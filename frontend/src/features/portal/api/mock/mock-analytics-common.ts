import { ApiError } from '@/lib/api'
import type { CustomerSegmentCode, Granularity, ReportTotals } from '../analytics-types'
import { addDays, startOfWeek, type MockOrder } from './mock-analytics-data'
import { getStore, requireCapability, requirePermission } from './mock-state'

export const SEGMENT_LABELS: Record<CustomerSegmentCode, string> = {
  NEW: 'Nuevos',
  FREQUENT: 'Frecuentes',
  AT_RISK: 'En riesgo',
  DORMANT: 'Dormidos',
  OCCASIONAL: 'Ocasionales',
}

export const SEGMENT_ORDER: CustomerSegmentCode[] = ['NEW', 'FREQUENT', 'AT_RISK', 'DORMANT', 'OCCASIONAL']

export const round = (value: number, digits = 0) => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function totalsOf(orders: MockOrder[]): ReportTotals {
  const active = orders.filter((order) => !order.cancelled)
  const lines = active.flatMap((order) => order.lines)
  const revenue = lines.reduce((sum, line) => sum + line.revenue, 0)
  return {
    revenue,
    orders: active.length,
    units: lines.reduce((sum, line) => sum + line.units, 0),
    averageTicket: active.length ? Math.round(revenue / active.length) : 0,
    customers: new Set(active.map((order) => order.personId)).size,
    discounts: lines.reduce((sum, line) => sum + line.discount, 0),
    cancelledOrders: orders.length - active.length,
    cancellationRate: orders.length ? round((orders.length - active.length) / orders.length, 4) : 0,
  }
}

export function inRange(orders: MockOrder[], from: Date, to: Date, branchId?: string): MockOrder[] {
  return orders.filter((order) => order.day >= from && order.day <= to && (!branchId || order.branchId === branchId))
}

export function bucketStart(day: Date, granularity: Granularity): Date {
  if (granularity === 'DAY') return day
  if (granularity === 'WEEK') return startOfWeek(day)
  return new Date(day.getFullYear(), day.getMonth(), 1)
}

export function nextBucket(start: Date, granularity: Granularity): Date {
  if (granularity === 'DAY') return addDays(start, 1)
  if (granularity === 'WEEK') return addDays(start, 7)
  return new Date(start.getFullYear(), start.getMonth() + 1, 1)
}

export function invalidRange(): ApiError {
  return new ApiError('El rango de fechas no es válido. Elige un rango de máximo 366 días.', { status: 400, code: 'INVALID_RANGE' })
}

export function guard(storeId: string) {
  const store = getStore(storeId)
  requirePermission(store, 'ANALYTICS_READ')
  requireCapability(store, 'ADVANCED_REPORTS')
  return store
}
