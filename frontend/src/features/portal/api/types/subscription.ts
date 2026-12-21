import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/** `PlanResponse`. `max*: null` = ilimitado. */
export type Plan = Schemas['PlanResponse']

export type UsageItem = Schemas['SubscriptionResponseQuota']

/** `GET /stores/{id}/subscription` (plan §4.6). */
export type Subscription = Schemas['SubscriptionResponse']

/** `SubscriptionPaymentView` (el contrato tipa `provider` como texto; el frontend lo acota). */
export type SubscriptionPayment = Omit<Schemas['SubscriptionPaymentView'], 'provider'> & { provider: 'SIMULATED' | 'WOMPI' }

/** `POST /stores/{id}/subscription/simulated-payments`. */
export type SimulatedPaymentInput = Schemas['SimulatedPaymentRequest']

export interface SimulatedPaymentResult {
  payment: SubscriptionPayment
  subscription: Subscription
}

/** `POST /stores/{id}/subscription/checkout` (Wompi, `CheckoutRequest` / `CheckoutResponse`). */
export type CheckoutInput = Schemas['CheckoutRequest']

export type CheckoutResult = Schemas['CheckoutResponse']
