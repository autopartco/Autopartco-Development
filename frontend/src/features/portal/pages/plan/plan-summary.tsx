import type { Subscription } from '../../api/types'
import { StatusBadge } from '@/components/common/status-badge'
import { UsageMeter } from '../../components/usage-meter'
import { planCapabilities } from '../../lib/plan-capabilities'
import { formatDate, formatDays, SUBSCRIPTION_STATUS_LABEL, SUBSCRIPTION_STATUS_TONE } from '../../lib/labels'


/** Estado del plan, vigencia y uso de cupos: sección abierta (sin tarjeta), lo primero que se revisa. */
export function PlanSummary({ subscription }: { subscription: Subscription }) {
  const days = subscription.daysRemaining
  const capabilities = planCapabilities(subscription.plan)
  return (
    <section aria-labelledby="plan-actual" className="flex flex-col gap-5 border-l-2 border-ap-graphite pl-4">
      <div className="flex flex-col gap-1.5">
        <p className="ap-index">Tu plan</p>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="plan-actual" className="text-block-title text-ap-ink">
            Plan {subscription.plan.name}
          </h2>
          {SUBSCRIPTION_STATUS_LABEL[subscription.status].toLowerCase() !== subscription.plan.name.toLowerCase() ? (
            <StatusBadge tone={SUBSCRIPTION_STATUS_TONE[subscription.status]}>{SUBSCRIPTION_STATUS_LABEL[subscription.status]}</StatusBadge>
          ) : null}
        </div>
        <p className="text-sm text-ap-muted">
          {subscription.status === 'EXPIRED'
            ? `Tu suscripción venció${subscription.validThrough ? ` el ${formatDate(subscription.validThrough)}` : ''}.`
            : subscription.validThrough
              ? `${subscription.status === 'TRIALING' ? 'Tu prueba termina' : 'Pagado hasta'} el ${formatDate(subscription.validThrough)}${days !== null ? ` (${days === 0 ? 'vence hoy' : `quedan ${formatDays(days)}`})` : ''}.`
              : 'Aún no tienes una vigencia asignada.'}
        </p>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <UsageMeter capacity="PRODUCTS" used={subscription.usage.products.used} limit={subscription.usage.products.limit} />
        <UsageMeter capacity="BRANCHES" used={subscription.usage.branches.used} limit={subscription.usage.branches.limit} />
        <UsageMeter capacity="USERS" used={subscription.usage.users.used} limit={subscription.usage.users.limit} />
      </div>
      {capabilities.available.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold text-ap-ink">Funciones incluidas</h3>
          <p className="text-sm text-ap-ink">{capabilities.available.map((info) => info.label).join(' · ')}</p>
        </div>
      ) : null}
      {capabilities.comingSoon.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold text-ap-ink">En camino</h3>
          <p className="text-sm text-ap-muted">
            {capabilities.comingSoon.map((info) => info.label).join(' · ')}. Aún no están activas y no cuentan como funciones contratadas.
          </p>
        </div>
      ) : null}
    </section>
  )
}
