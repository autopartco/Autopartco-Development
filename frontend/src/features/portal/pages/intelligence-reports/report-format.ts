import type { Granularity, SalesReport } from '../../api/analytics-types'
import { humanizeCode } from '../../lib/labels'

export const compactCOP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', notation: 'compact', maximumFractionDigits: 1 })
export const percent = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 })

export const GRANULARITY_UNIT: Record<Granularity, string> = { DAY: 'día', WEEK: 'semana', MONTH: 'mes' }

export function defaultGranularity(days: number): Granularity {
  return days <= 31 ? 'DAY' : days <= 120 ? 'WEEK' : 'MONTH'
}

/** Filas visibles antes de «Ver todos». */
export const PREVIEW_ROWS = 10

export function reportCsv(report: SalesReport): (string | number)[][] {
  const { totals, previous } = report
  return [
    ['Reporte de ventas', `${report.from} a ${report.to}`],
    [],
    ['Resumen', 'Periodo', 'Periodo anterior'],
    ['Ingresos (COP)', totals.revenue, previous.revenue],
    ['Pedidos', totals.orders, previous.orders],
    ['Unidades', totals.units, previous.units],
    ['Ticket promedio (COP)', totals.averageTicket, previous.averageTicket],
    ['Clientes', totals.customers, previous.customers],
    ['Descuentos (COP)', totals.discounts, previous.discounts],
    ['Pedidos cancelados', totals.cancelledOrders, previous.cancelledOrders],
    ['Tasa de cancelación', totals.cancellationRate, previous.cancellationRate],
    [],
    ['Serie', 'Inicio del periodo', 'Ingresos (COP)', 'Pedidos', 'Unidades'],
    ...report.series.map((point) => ['', point.periodStart, point.revenue, point.orders, point.units]),
    [],
    ['Por sucursal', 'Ingresos (COP)', 'Pedidos', 'Unidades'],
    ...report.byBranch.map((row) => [row.branchName, row.revenue, row.orders, row.units]),
    [],
    ['Por categoría', 'Ingresos (COP)', 'Unidades'],
    ...report.byCategory.map((row) => [humanizeCode(row.categoryCode), row.revenue, row.units]),
    [],
    ['Productos más vendidos', 'SKU', 'Ingresos (COP)', 'Unidades'],
    ...report.topProducts.map((row) => [row.name, row.sku ?? '', row.revenue, row.units]),
  ]
}
