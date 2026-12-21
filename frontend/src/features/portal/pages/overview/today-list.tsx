import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/format'
import type { Dashboard } from '../../api/types'
import { usePortal } from '../../context'
import type { Tone } from '../../lib/labels'
import { BranchScope } from './branch-scope'
import { todayItems } from './today-items'

const TONE_TEXT: Record<Tone, string> = {
  danger: 'text-ap-danger',
  warning: 'text-ap-warning',
  info: 'text-ap-info',
  success: 'text-ap-success',
  neutral: 'text-ap-ink',
}

/** Filas accionables: cifra a la izquierda (tabular), qué pasa, y la acción que lo resuelve. */
export function TodayList({ data }: { data: Dashboard }) {
  const { storeId, can } = usePortal()
  const items = todayItems(data, `/portal/${encodeURIComponent(storeId)}`, can)

  return (
    <section aria-labelledby="hoy-titulo" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <p className="ap-index">Inicio / Hoy</p>
        <h2 id="hoy-titulo" className="text-block-title text-ap-ink">
          Qué atender hoy
        </h2>
        <BranchScope />
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg border border-ap-line px-4 py-5 text-sm text-ap-muted">
          <strong className="font-semibold text-ap-ink">Todo al día.</strong> No hay pedidos por confirmar o despachar ni publicaciones agotadas.
        </p>
      ) : (
        <ul className="divide-y divide-ap-line rounded-lg border border-ap-line">
          {items.map((item) => (
            <li key={item.key} className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 px-3 py-3 sm:grid-cols-[4rem_minmax(0,1fr)_auto] sm:px-4">
              <p className={`ap-price text-right text-2xl leading-none ${TONE_TEXT[item.tone]}`} aria-hidden>
                {item.count !== undefined ? formatNumber(item.count) : '—'}
              </p>
              <div className="min-w-0">
                <p className="font-semibold text-ap-ink">
                  {item.count !== undefined ? <span className="sr-only">{formatNumber(item.count)} </span> : null}
                  {item.title}
                </p>
                <p className="text-sm text-ap-muted">{item.detail}</p>
              </div>
              <Button variant="outline" className="col-span-2 h-11 px-4 sm:col-span-1" nativeButton={false} render={<Link to={item.to} />}>
                {item.cta}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
