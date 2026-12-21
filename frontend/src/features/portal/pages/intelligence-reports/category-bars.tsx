import { useState } from 'react'
import { ChartEmpty } from '@/components/common/chart-section'
import { Button } from '@/components/ui/button'
import { formatCOP, formatNumber } from '@/lib/format'
import { CHART_BG } from '@/lib/chart-palette'
import { cn } from '@/lib/utils'
import type { CategoryBreakdown } from '../../api/analytics-types'
import { humanizeCode } from '../../lib/labels'
import { PREVIEW_ROWS, percent } from './report-format'

function ShowAllToggle({ total, expanded, onToggle }: { total: number; expanded: boolean; onToggle: () => void }) {
  if (total <= PREVIEW_ROWS) return null
  return (
    <Button type="button" variant="outline" className="self-start" aria-expanded={expanded} onClick={onToggle}>
      {expanded ? 'Ver menos' : `Ver todos (${total})`}
    </Button>
  )
}

/**
 * Ventas por categoría como barras horizontales ordenadas (§20.4 B) en grafito: el rojo queda para la serie
 * principal del panel (ingresos en el tiempo). Las cifras van en texto, con su participación; la barra es apoyo.
 */
export function CategoryBars({ rows, total }: { rows: CategoryBreakdown[]; total: number }) {
  const [expanded, setExpanded] = useState(false)
  const sorted = rows.toSorted((a, b) => b.revenue - a.revenue)
  const max = sorted[0]?.revenue ?? 0
  const shown = expanded ? sorted : sorted.slice(0, PREVIEW_ROWS)
  if (sorted.length === 0) return <ChartEmpty>Sin ventas por categoría en este periodo.</ChartEmpty>
  return (
    // Sin scroll anidado (§22.6): las primeras filas y «Ver todos» expande en la misma página.
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-3">
        {shown.map((row) => (
          <li key={row.categoryId} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold text-ap-ink">{humanizeCode(row.categoryCode)}</span>
              <span className="ap-num shrink-0 text-ap-ink">{formatCOP(row.revenue)}</span>
            </div>
            <div className="flex items-center gap-2">
              <div aria-hidden className={cn('h-2 flex-1', CHART_BG.track)}>
                <div className={cn('h-full', CHART_BG.secondary)} style={{ width: `${max > 0 ? Math.max(1, (row.revenue / max) * 100) : 0}%` }} />
              </div>
              <span className="w-28 shrink-0 text-right text-xs text-ap-muted tabular-nums">
                {total > 0 ? `${percent.format(row.revenue / total)} · ` : ''}
                {formatNumber(row.units)} u.
              </span>
            </div>
          </li>
        ))}
      </ol>
      <ShowAllToggle total={sorted.length} expanded={expanded} onToggle={() => setExpanded((value) => !value)} />
    </div>
  )
}
