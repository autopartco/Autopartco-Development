import { useMemo } from 'react'
import { LineChartIcon } from 'lucide-react'
import { AnalyticsChart, type ChartPoint } from '@/components/common/analytics-chart'
import { ChartEmpty, ChartSection, ChartSkeleton } from '@/components/common/chart-section'
import { DataTable } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { formatCOP, formatNumber } from '@/lib/format'
import type { SalesReport, TopProduct } from '../../api/analytics-types'
import { Delta } from '../../components/bento'
import { dateLabel, periodLabel } from '../../lib/analytics'
import { CategoryBars } from './category-bars'
import { ComparisonTable } from './comparison-table'
import { BRANCH_COLUMNS, PRODUCT_COLUMNS } from './report-columns'
import { GRANULARITY_UNIT, PREVIEW_ROWS, compactCOP } from './report-format'

function TopProductsTable({ rows }: { rows: TopProduct[] }) {
  // Paginada por la propia tabla: el orden se aplica a todos los productos, no solo a los visibles.
  return (
    <DataTable
      caption="Productos más vendidos del periodo"
      columns={PRODUCT_COLUMNS}
      rows={rows}
      getRowId={(row) => row.productId}
      defaultSort={{ columnId: 'ingresos', direction: 'desc' }}
      pageSize={PREVIEW_ROWS}
    />
  )
}

export function ReportSkeleton() {
  return (
    <div className="grid items-start gap-x-8 gap-y-8 lg:grid-cols-3">
      <ChartSkeleton kind="bars" label="Cargando el reporte" className="lg:col-span-2" />
      <ChartSkeleton kind="list" label="Cargando las categorías" />
      <ChartSkeleton kind="list" label="Cargando la comparación" className="lg:col-span-3" />
    </div>
  )
}

/**
 * Reporte (§20.6). Pregunta principal: «¿cuánto vendí en este periodo y cómo se repartió en el tiempo?» →
 * ingresos por día/semana/mes con la cifra total arriba. Le siguen «¿qué categorías lo explican?», la
 * comparación exacta con el periodo anterior y los desgloses por sucursal y producto.
 */
export function ReportView({ report }: { report: SalesReport }) {
  const points = useMemo<ChartPoint[]>(
    () =>
      report.series.map((point) => ({
        label: periodLabel(point.periodStart, report.granularity),
        detail: `${periodLabel(point.periodStart, report.granularity)}: ${formatCOP(point.revenue)} · ${formatNumber(point.orders)} ${point.orders === 1 ? 'pedido' : 'pedidos'}`,
        bar: point.revenue,
      })),
    [report.series, report.granularity],
  )
  const period = `${dateLabel(report.from)} – ${dateLabel(report.to)}`
  const categoriesTotal = report.byCategory.reduce((sum, row) => sum + row.revenue, 0)

  if (report.totals.orders === 0 && report.totals.cancelledOrders === 0) {
    return (
      <EmptyState
        icon={<LineChartIcon />}
        title="Sin ventas en este periodo"
        description={`No hay pedidos entre el ${dateLabel(report.from)} y el ${dateLabel(report.to)}. Prueba con un periodo más largo o con otra sucursal.`}
      />
    )
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid items-start gap-x-8 gap-y-8 lg:grid-cols-3">
        <ChartSection
          className="lg:col-span-2"
          title={`¿Cuánto vendiste cada ${GRANULARITY_UNIT[report.granularity]}?`}
          meta={`${period} · ingresos en COP por ${GRANULARITY_UNIT[report.granularity]}`}
          source="Fuente: pedidos de tu almacén en Autopartco. El eje parte de 0."
          lead={
            <div className="flex flex-col gap-1">
              <p className="ap-price text-3xl leading-none text-ap-ink">{formatCOP(report.totals.revenue)}</p>
              <Delta current={report.totals.revenue} previous={report.previous.revenue} />
            </div>
          }
        >
          {points.length > 0 ? (
            <AnalyticsChart mode="bars" points={points} label="Ingresos del periodo" formatAxis={(value) => compactCOP.format(value)} tableHeaders={['Periodo', 'Ingresos y pedidos']} />
          ) : (
            <ChartEmpty>No hay puntos de la serie para este periodo.</ChartEmpty>
          )}
        </ChartSection>
        <ChartSection title="¿Qué categorías generan más ingresos?" meta={`${period} · COP y participación`}>
          <CategoryBars rows={report.byCategory} total={categoriesTotal} />
        </ChartSection>
      </div>

      <section aria-labelledby="rep-comparacion" className="flex min-w-0 flex-col gap-3 border-t border-ap-line-strong pt-4">
        <h2 id="rep-comparacion" className="text-base font-semibold text-ap-ink">
          ¿Cómo se compara con el periodo anterior?
        </h2>
        <ComparisonTable totals={report.totals} previous={report.previous} />
      </section>

      {/* Con una sola sucursal el desglose repite los totales: solo se muestra con dos o más. */}
      {report.byBranch.length > 1 ? (
        <section aria-labelledby="rep-sucursales" className="flex min-w-0 flex-col gap-3 border-t border-ap-line-strong pt-4">
          <h2 id="rep-sucursales" className="text-base font-semibold text-ap-ink">
            ¿Qué sucursal vende más?
          </h2>
          <DataTable caption="Ventas por sucursal" columns={BRANCH_COLUMNS} rows={report.byBranch} getRowId={(row) => row.branchId} defaultSort={{ columnId: 'ingresos', direction: 'desc' }} />
        </section>
      ) : null}
      <section aria-labelledby="rep-productos" className="flex min-w-0 flex-col gap-3 border-t border-ap-line-strong pt-4">
        <h2 id="rep-productos" className="text-base font-semibold text-ap-ink">
          Productos más vendidos
        </h2>
        {report.topProducts.length === 0 ? (
          <ChartEmpty>Ningún producto vendido en este periodo.</ChartEmpty>
        ) : (
          <TopProductsTable rows={report.topProducts} />
        )}
      </section>
    </div>
  )
}
