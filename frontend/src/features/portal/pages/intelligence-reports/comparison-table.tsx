import { formatCOP, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ReportTotals } from '../../api/analytics-types'
import { percent } from './report-format'

/** Variación porcentual con texto y flecha (no solo color). `inverse`: subir es malo (cancelaciones). */
function Variation({ current, previous, inverse = false }: { current: number; previous: number; inverse?: boolean }) {
  if (previous === 0) return <span className="text-ap-muted">{current === 0 ? 'Sin datos en ninguno' : 'Sin dato anterior'}</span>
  const change = ((current - previous) / previous) * 100
  const rounded = Math.round(Math.abs(change))
  if (rounded === 0) return <span className="text-ap-muted">Igual</span>
  const up = change > 0
  const good = inverse ? !up : up
  return (
    <span className={cn('font-semibold tabular-nums', good ? 'text-ap-success' : 'text-ap-danger')}>
      <span aria-hidden>{up ? '▲' : '▼'}</span> {up ? 'Sube' : 'Baja'} {formatNumber(rounded)} %
    </span>
  )
}

interface ComparisonRow {
  id: string
  label: string
  current: number
  previous: number
  format: (value: number) => string
  inverse?: boolean
  note?: string
}

/**
 * «¿Cómo se compara con el periodo anterior?»: tabla de valores exactos en lugar de siete tarjetas KPI
 * (§20.6). Las variaciones van en texto y flecha; cancelaciones y descuentos se leen al revés (subir es malo).
 */
export function ComparisonTable({ totals, previous }: { totals: ReportTotals; previous: ReportTotals }) {
  const rows: ComparisonRow[] = [
    { id: 'ingresos', label: 'Ingresos', current: totals.revenue, previous: previous.revenue, format: formatCOP },
    { id: 'pedidos', label: 'Pedidos', current: totals.orders, previous: previous.orders, format: formatNumber },
    { id: 'ticket', label: 'Ticket promedio', current: totals.averageTicket, previous: previous.averageTicket, format: formatCOP },
    { id: 'unidades', label: 'Unidades vendidas', current: totals.units, previous: previous.units, format: formatNumber },
    { id: 'clientes', label: 'Clientes', current: totals.customers, previous: previous.customers, format: formatNumber },
    { id: 'descuentos', label: 'Descuentos otorgados', current: totals.discounts, previous: previous.discounts, format: formatCOP, inverse: true },
    {
      id: 'cancelados',
      label: 'Pedidos cancelados',
      current: totals.cancelledOrders,
      previous: previous.cancelledOrders,
      format: formatNumber,
      inverse: true,
      note: `${percent.format(totals.cancellationRate)} de los pedidos`,
    },
  ]
  return (
    <div className="overflow-x-auto rounded-md border border-ap-line" tabIndex={0} role="region" aria-label="Comparación con el periodo anterior">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <caption className="sr-only">Cifras del periodo frente al periodo anterior</caption>
        <thead className="bg-ap-paper">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold text-ap-ink">
              Indicador
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold text-ap-ink">
              Este periodo
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold text-ap-ink">
              Periodo anterior
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold text-ap-ink">
              Variación
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-ap-line">
              <th scope="row" className="px-3 py-2.5 font-medium text-ap-ink">
                {row.label}
                {row.note ? <span className="block text-xs font-normal text-ap-muted">{row.note}</span> : null}
              </th>
              <td className="ap-num px-3 py-2.5 font-semibold text-ap-ink">{row.format(row.current)}</td>
              <td className="ap-num px-3 py-2.5 text-ap-muted">{row.format(row.previous)}</td>
              <td className="ap-num px-3 py-2.5">
                <Variation current={row.current} previous={row.previous} inverse={row.inverse} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
