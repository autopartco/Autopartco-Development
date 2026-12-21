import { Link } from 'react-router'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { StatusBadge } from '@/components/common/status-badge'
import { formatNumber } from '@/lib/format'
import { getAlertService } from '../../api/alert-service'
import type { StoreAlert } from '../../api/alert-types'
import { QueryBoundary } from '../../components/query-boundary'
import { usePortal } from '../../context'
import { useStoreQuery } from '../../hooks'
import { alertTarget, SEVERITY_LABEL } from '../../lib/alerts'
import { formatDateTime } from '../../lib/labels'

/** Alertas abiertas (misma caché que el panel de la campana): gravedad, título y a dónde ir. */
export function OpenAlerts() {
  const { storeId, can } = usePortal()
  const base = `/portal/${encodeURIComponent(storeId)}`
  const alerts = useStoreQuery('alerts:list:open', async (id) => (await getAlertService()).list(id, 'open'))

  return (
    <section aria-labelledby="alertas-titulo" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="alertas-titulo" className="text-base font-semibold text-ap-ink">
          Alertas abiertas
          {alerts.data && alerts.data.length > 0 ? <span className="ml-2 font-normal text-ap-muted tabular-nums">{formatNumber(alerts.data.length)}</span> : null}
        </h2>
        <Link to={`${base}/alertas`} className="inline-flex min-h-11 items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline">
          Ver todas las alertas
        </Link>
      </div>
      <QueryBoundary result={alerts} what="las alertas" skeleton={<ListSkeleton rows={2} label="Cargando las alertas" />}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="rounded-lg border border-ap-line px-4 py-5 text-sm text-ap-muted">Sin alertas abiertas. Te avisaremos aquí si una venta cae o un producto se agota.</p>
          ) : (
            <ul className="divide-y divide-ap-line rounded-lg border border-ap-line">
              {rows.slice(0, 4).map((alert) => (
                <AlertRow key={alert.id} alert={alert} to={alertTarget(alert, storeId, can)?.to ?? `${base}/alertas`} />
              ))}
            </ul>
          )
        }
      </QueryBoundary>
    </section>
  )
}

function AlertRow({ alert, to }: { alert: StoreAlert; to: string }) {
  const severity = SEVERITY_LABEL[alert.severity]
  const unread = alert.readAt === null
  return (
    <li className={unread ? 'shadow-[inset_3px_0_0_var(--ap-red)]' : undefined}>
      <Link to={to} className="flex flex-col gap-1 px-4 py-3 hover:bg-ap-paper sm:flex-row sm:items-center sm:gap-3">
        <StatusBadge tone={severity.tone} className="shrink-0">
          {severity.label}
        </StatusBadge>
        <span className={`min-w-0 flex-1 text-sm text-ap-ink ${unread ? 'font-semibold' : 'font-medium'}`}>
          {alert.title}
          {unread ? <span className="sr-only"> (sin leer)</span> : null}
        </span>
        <time dateTime={alert.createdAt} className="ap-ref shrink-0 text-ap-muted">
          {formatDateTime(alert.createdAt)}
        </time>
      </Link>
    </li>
  )
}
