import { Link } from 'react-router'
import { formatCOP, formatNumber } from '@/lib/format'
import type { Dashboard } from '../../api/types'
import { usePortal } from '../../context'
import { BranchScope } from './branch-scope'

/** Dos cifras del mes (no un tablero): sirven para saber si conviene revisar Ventas. */
export function MonthSales({ data }: { data: Dashboard }) {
  const { storeId, can } = usePortal()
  return (
    <section aria-labelledby="mes-titulo" className="flex flex-col gap-3 border-t border-ap-line-strong pt-4">
      <div className="flex flex-col gap-1">
        <h2 id="mes-titulo" className="text-base font-semibold text-ap-ink">
          Este mes
        </h2>
        <BranchScope />
      </div>
      <dl className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm text-ap-muted">Ingresos</dt>
          <dd className="ap-price text-xl text-ap-ink">{formatCOP(data.sales.revenueThisMonth)}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm text-ap-muted">Pedidos</dt>
          <dd className="ap-price text-xl text-ap-ink">{formatNumber(data.sales.ordersThisMonth)}</dd>
        </div>
      </dl>
      <p className="text-xs text-ap-muted">Ingresos de pedidos no cancelados.</p>
      {can('ORDER_READ') ? (
        <Link to={`/portal/${encodeURIComponent(storeId)}/ventas`} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline">
          Ver ventas y tendencias
        </Link>
      ) : null}
    </section>
  )
}
