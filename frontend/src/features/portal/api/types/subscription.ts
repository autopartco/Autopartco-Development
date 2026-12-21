import type { SubscriptionStatus } from './stores'

/** `PlanResponse`. `max*: null` = ilimitado. */
export interface Plan {
  id: string
  code: string
  name: string
  description: string | null
  monthlyPriceCop: number
  currency: 'COP'
  features: string[]
  recommended: boolean
  enabled: boolean
  maxBranches: number | null
  maxProducts: number | null
  maxUsers: number | null
  capabilities: string[]
}

export interface UsageItem {
  used: number
  limit: number | null
}

/** `GET /stores/{id}/subscription` (plan §4.6). */
export interface Subscription {
  storeId: string
  status: SubscriptionStatus
  plan: Plan
  selectedPlan: Plan | null
  trialStartsAt: string | null
  trialEndsAt: string | null
  paidThrough: string | null
  validThrough: string | null
  daysRemaining: number | null
  usage: Record<'branches' | 'products' | 'users', UsageItem>
  capabilities: string[]
  paymentMode: 'SIMULATED' | 'WOMPI' | 'NONE'
  canManage: boolean
  planChangeAllowed: boolean
}

export interface SubscriptionPayment {
  id: string
  reference: string
  provider: 'SIMULATED' | 'WOMPI'
  planCode: string
  planName: string
  months: number
  amountCop: number
  currency: 'COP'
  status: string
  createdAt: string
  paidAt: string | null
  periodStartsAt: string | null
  periodEndsAt: string | null
}

/** `POST /stores/{id}/subscription/simulated-payments`. */
export interface SimulatedPaymentInput {
  planId: string
  months: number
  simulatedOutcome: 'APPROVED' | 'REJECTED'
  clientRequestId: string
}

export interface SimulatedPaymentResult {
  payment: SubscriptionPayment
  subscription: Subscription
}

/** `POST /stores/{id}/subscription/checkout` (Wompi, `CheckoutRequest` / `CheckoutResponse`). */
export interface CheckoutInput {
  planId: string
  months: number
}

export interface CheckoutResult {
  reference: string
  checkoutUrl: string
  amountInCents: number
  currency: string
  prepaidMonths: number
}
