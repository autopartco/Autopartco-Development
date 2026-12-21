import type { ReactNode } from 'react'
import { ApiError } from '@/lib/api'
import type { PaymentIndicatorState } from '@/components/common/payment-status-indicator'
import type { PendingCheckout } from '@/lib/pending-checkout'
import type { SubscriptionPayment } from '../../api/types'

/** Estados finales de `WompiWebhookProcessor`; cualquier otro (o ninguno) se sigue esperando. */
export type FailedStatus = 'DECLINED' | 'ERROR' | 'VOIDED'
export const FAILED_STATUSES: readonly string[] = ['DECLINED', 'ERROR', 'VOIDED'] satisfies FailedStatus[]

export type Phase =
  | { kind: 'checking' }
  | { kind: 'approved'; payment: SubscriptionPayment }
  | { kind: 'failed'; payment: SubscriptionPayment; status: FailedStatus }
  | { kind: 'timeout' }
  | { kind: 'error'; error: unknown }

/** El `id` de Wompi solo se muestra para soporte: se acepta un formato acotado y nada más. */
export function safeTransactionId(value: string | null): string | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  return /^[A-Za-z0-9-]{1,64}$/.test(trimmed) ? trimmed : undefined
}

export function storePath(storeId: string, section: string): string {
  return `/portal/${encodeURIComponent(storeId)}/${section}`
}

export function monthsLabel(months: number): string {
  return months === 1 ? '1 mes' : `${months} meses`
}

export const isCode = (error: unknown, code: string) => error instanceof ApiError && error.code === code

export interface ResultView {
  indicator?: PaymentIndicatorState
  /** Texto para lectores de pantalla (región `role="status"` del indicador). */
  announce: string
  title: string
  description: ReactNode
}

export function viewOf(phase: Phase, checkout: PendingCheckout): ResultView {
  switch (phase.kind) {
    case 'checking':
      return {
        indicator: 'pending',
        announce: 'Verificando el pago con Wompi.',
        title: 'Estamos confirmando tu pago',
        description: 'Wompi nos está enviando la confirmación del pago. Suele tardar unos segundos; no cierres esta página.',
      }
    case 'approved':
      return {
        indicator: 'approved',
        announce: 'Pago aprobado.',
        title: 'Tu pago fue aprobado',
        description: `Tu plan ${phase.payment.planName || checkout.planName} quedó activo por ${monthsLabel(phase.payment.months || checkout.months)}. Ya puedes usar todo lo que incluye.`,
      }
    case 'failed':
      if (phase.status === 'VOIDED') {
        return {
          indicator: 'declined',
          announce: 'El pago fue anulado.',
          title: 'El pago fue anulado',
          description: 'Wompi anuló esta transacción y tu plan no cambió. Si tienes dudas sobre un cargo, escríbenos con la referencia.',
        }
      }
      return {
        indicator: 'declined',
        announce: phase.status === 'ERROR' ? 'No se pudo completar el pago.' : 'Pago rechazado.',
        title: phase.status === 'ERROR' ? 'No se pudo completar el pago' : 'Wompi rechazó el pago',
        description: 'No se hizo ningún cobro y tu plan no cambió. Puedes intentarlo de nuevo, si quieres con otro medio de pago.',
      }
    case 'timeout':
      return {
        indicator: 'waiting',
        announce: 'La confirmación del pago está tardando.',
        title: 'La confirmación está tardando',
        description:
          'Wompi puede tardar unos minutos en confirmar el pago. Cuando llegue, lo verás reflejado en tu plan; no hace falta pagar de nuevo.',
      }
    case 'error':
      return {
        announce: 'No pudimos consultar el estado del pago.',
        title: 'No pudimos consultar tu pago',
        description: 'Esto no significa que el pago haya fallado. Vuelve a intentarlo en un momento.',
      }
  }
}

export const BUTTON = 'h-11 w-full px-5 sm:w-auto'
