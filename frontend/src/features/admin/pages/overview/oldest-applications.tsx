import { Link } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton'
import type { AsyncResult } from '@/lib/use-async'
import { formatDate } from '@/features/portal/lib/labels'
import type { StoreApplication } from '../../api/types'
import { AdminQueryError, AdminSection } from '../../components/admin-kit'
import { timeOf } from '../../lib/labels'
import { daysWaiting, waitingLabel } from './helpers'

/** Las solicitudes que más tiempo llevan esperando, con NIT y fecha en mono. */
export function OldestApplications({ result }: { result: AsyncResult<StoreApplication[]> }) {
  const oldest = [...(result.data ?? [])].sort((a, b) => timeOf(a.createdAt) - timeOf(b.createdAt)).slice(0, 5)
  return (
    <AdminSection
      id="cola-titulo"
      title="Solicitudes que más esperan"
      meta="Orden: fecha de envío, de la más antigua a la más reciente"
      actions={
        <Link to="/admin/solicitudes" className="inline-flex min-h-11 items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline">
          Ver la cola completa
        </Link>
      }
    >
      {result.data === undefined ? (
        result.status === 'error' ? (
          <AdminQueryError error={result.error} what="las solicitudes" onRetry={result.retry} />
        ) : (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">Cargando las solicitudes…</span>
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} aria-hidden className="h-12" />
            ))}
          </div>
        )
      ) : oldest.length === 0 ? (
        <p className="border-l-2 border-ap-line-strong py-1 pl-3 text-sm text-ap-muted">No hay solicitudes en espera. Las nuevas aparecerán aquí por orden de llegada.</p>
      ) : (
        <ol className="divide-y divide-ap-line border-y border-ap-line">
          {oldest.map((item) => {
            const days = daysWaiting(item.createdAt)
            return (
              <li key={item.applicationId}>
                <Link
                  to="/admin/solicitudes"
                  state={{ open: item.applicationId }}
                  className="grid gap-x-4 gap-y-0.5 px-1 py-3 hover:bg-ap-paper sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ap-ink">{item.businessName}</span>
                    <span className="ap-ref text-ap-muted">NIT {item.nit}</span>
                  </span>
                  <span className="flex flex-col sm:items-end">
                    <time dateTime={item.createdAt} className="ap-ref text-ap-ink">
                      {formatDate(item.createdAt)}
                    </time>
                    <span className={days >= 3 ? 'text-xs font-medium text-ap-warning' : 'text-xs text-ap-muted'}>{waitingLabel(days)}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </AdminSection>
  )
}
