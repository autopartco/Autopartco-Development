import { Link } from 'react-router'
import { HelpHint } from '@/components/common/help-hint'
import { Skeleton } from '@/components/ui/skeleton'
import { usePortal } from '../context'
import { formatDays, SUBSCRIPTION_STATUS_TONE } from '../lib/labels'
import { StatusBadge } from '@/components/common/status-badge'

/** Insignia del plan en la barra superior: nombre y días restantes; lleva a "Plan y suscripción". */
export function PlanBadge() {
  const { subscription, storeId } = usePortal()
  if (!subscription) return <Skeleton aria-hidden className="h-5 w-28" />

  const days = subscription.daysRemaining
  let text: string
  let explanation: string
  switch (subscription.status) {
    case 'TRIALING':
      text = days === null ? 'Prueba gratuita' : `Prueba · ${formatDays(days)}`
      explanation = days === null ? 'Periodo de prueba. Elige un plan antes de que termine para seguir operando.' : `Periodo de prueba: quedan ${formatDays(days)}. Al terminar, elige un plan para seguir operando.`
      break
    case 'ACTIVE':
      text = days === null ? `Plan ${subscription.plan.name}` : `${subscription.plan.name} · ${formatDays(days)}`
      explanation = days === null ? `Plan ${subscription.plan.name} activo.` : `Quedan ${formatDays(days)} de tu suscripción. Renueva antes de que venza.`
      break
    case 'EXPIRED':
      text = 'Suscripción vencida'
      explanation = 'La suscripción venció. Elige un plan en Plan y suscripción para reactivar el almacén.'
      break
    default:
      text = 'Configuración pendiente'
      explanation = 'Falta completar la configuración del plan. Revísala en Plan y suscripción.'
  }
  return (
    <span className="inline-flex items-center gap-1">
      <Link
        to={`/portal/${encodeURIComponent(storeId)}/plan`}
        aria-label={`${text}. Ver plan y suscripción`}
        className="inline-flex min-h-11 items-center rounded-sm lg:min-h-10"
      >
        <StatusBadge tone={SUBSCRIPTION_STATUS_TONE[subscription.status]}>{text}</StatusBadge>
      </Link>
      <HelpHint label="Ayuda: insignia del plan">{explanation}</HelpHint>
    </span>
  )
}
