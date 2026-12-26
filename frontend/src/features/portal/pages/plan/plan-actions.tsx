import { MessageSquareIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { Plan, Subscription } from '../../api/types'
import { type Billing } from '../../components/plan-card'
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/common/segmented'
import { offersSalesContact } from '../../lib/plan-capabilities'
import { formatDate } from '../../lib/labels'


function SalesContactAction({ onRequest }: { onRequest: () => void }) {
  return (
    <Button variant="ghost" className="h-11 w-full justify-start px-3" onClick={onRequest}>
      <MessageSquareIcon aria-hidden />
      Hablar con ventas
    </Button>
  )
}

export function BillingToggle({ value, onChange }: { value: Billing; onChange: (value: Billing) => void }) {
  const options: { value: Billing; label: string }[] = [
    { value: 'MONTHLY', label: 'Mensual' },
    { value: 'ANNUAL', label: 'Anual · 2 meses gratis' },
  ]
  return (
    <div role="group" aria-label="Periodo de facturación" className={SEGMENT_GROUP_CLASS}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)} className={segmentClass(value === option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function PlanAction(props: { plan: Plan; subscription: Subscription; onChoose: (plan: Plan) => void; onRequestQuote: () => void }) {
  return (
    <>
      <PurchaseAction {...props} />
      {offersSalesContact(props.plan) ? <SalesContactAction onRequest={props.onRequestQuote} /> : null}
    </>
  )
}

function PurchaseAction({
  plan,
  subscription,
  onChoose,
}: {
  plan: Plan
  subscription: Subscription
  onChoose: (plan: Plan) => void
}) {
  const isCurrent = plan.id === subscription.plan.id || plan.code === subscription.plan.code
  const free = plan.monthlyPriceCop === 0

  if (!subscription.canManage) return <p className="text-sm text-ap-muted">Solo el propietario puede cambiar el plan.</p>
  if (free) {
    return (
      <p className="text-sm text-ap-muted">
        {plan.code === 'TRY' ? 'Es el mes de prueba gratuita con el que empieza tu almacén: no se paga.' : 'Este plan no se contrata en línea. Escríbenos y te ayudamos.'}
      </p>
    )
  }
  if (subscription.paymentMode === 'NONE') {
    return <p className="text-sm text-ap-muted">El pago en línea no está disponible por ahora. Escríbenos y te ayudamos.</p>
  }
  if (!isCurrent && !subscription.planChangeAllowed) {
    return (
      <p className="text-sm text-ap-muted">
        Ya pagaste otro plan{subscription.paidThrough ? ` hasta el ${formatDate(subscription.paidThrough)}` : ''}. Podrás cambiar cuando termine ese periodo.
      </p>
    )
  }
  const label = isCurrent && subscription.status === 'ACTIVE' ? 'Extender periodo' : subscription.status === 'EXPIRED' ? 'Renovar con este plan' : 'Elegir este plan'
  return (
    <Button variant={plan.recommended ? 'default' : 'outline'} className="h-11 w-full px-4" onClick={() => onChoose(plan)}>
      {label}
    </Button>
  )
}

export function PlansSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-2">
      <span className="sr-only">Cargando los planes…</span>
      <div aria-hidden className="flex flex-col gap-px overflow-hidden rounded-md border border-ap-line">
        <Skeleton className="h-28 rounded-none" />
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-11 rounded-none" />
        ))}
      </div>
    </div>
  )
}
