import { Link } from 'react-router'
import { StatusBadge } from '@/components/common/status-badge'
import type { Dashboard } from '../../api/types'
import { UsageMeter } from '../../components/usage-meter'
import { usePortal } from '../../context'
import { formatDate, formatDays, SUBSCRIPTION_STATUS_LABEL, SUBSCRIPTION_STATUS_TONE } from '../../lib/labels'

export function PlanStatus({ data }: { data: Dashboard }) {
  const { storeId, activeBranches } = usePortal()
  const base = `/portal/${encodeURIComponent(storeId)}`
  const status = data.subscriptionStatus
  const days = data.daysRemaining
  const until = status === 'ACTIVE' ? data.paidThrough : data.trialEndsAt
  return (
    <section aria-labelledby="plan-titulo" className="flex flex-col gap-4 border-t border-ap-line-strong pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="plan-titulo" className="text-base font-semibold text-ap-ink">
          Plan {data.plan.name}
        </h2>
        {status && SUBSCRIPTION_STATUS_LABEL[status].toLowerCase() !== data.plan.name.toLowerCase() ? <StatusBadge tone={SUBSCRIPTION_STATUS_TONE[status]}>{SUBSCRIPTION_STATUS_LABEL[status]}</StatusBadge> : null}
      </div>
      <p className="-mt-2 text-sm text-ap-muted">
        {status === 'EXPIRED'
          ? 'Tu suscripción venció.'
          : until
            ? `Vigente hasta ${formatDate(until)}${days !== null && days !== undefined ? ` (${formatDays(days)})` : ''}.`
            : 'Sin fecha de vigencia.'}
      </p>
      {activeBranches.length > 1 ? <p className="-mt-2 text-xs text-ap-muted">El plan y los cupos son de todo el almacén, sin importar la sucursal elegida.</p> : null}
      <UsageMeter capacity="PRODUCTS" used={data.usage.products} limit={data.maxProducts} upgradeTo={`${base}/plan`} />
      <UsageMeter capacity="BRANCHES" used={data.usage.branches} limit={data.maxBranches} upgradeTo={`${base}/plan`} />
      <UsageMeter capacity="USERS" used={data.usage.users} limit={data.maxUsers} upgradeTo={`${base}/plan`} />
      <Link to={`${base}/plan`} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline">
        Ver plan y suscripción
      </Link>
    </section>
  )
}
