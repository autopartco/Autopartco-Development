import { apiRequest } from '@/lib/api'
import type { SubscriptionService } from '../subscription-service'
import type { CheckoutResult, Plan, SimulatedPaymentResult, Subscription, SubscriptionPayment } from '../types'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

/** `storesuite/subscription` (`SubscriptionController`, `PlanCatalogController`). */
export function createHttpSubscriptionService(): SubscriptionService {
  return {
    subscription: (storeId) => authRequest<Subscription>(storePath(storeId, '/subscription')),
    // Catálogo público: no necesita token.
    plans: () => apiRequest<Plan[]>('/plans'),
    payments: (storeId) => authRequest<SubscriptionPayment[]>(storePath(storeId, '/subscription/payments')),
    payment: (storeId, reference) =>
      authRequest<SubscriptionPayment>(storePath(storeId, `/subscription/payments/${encodeURIComponent(reference)}`)),
    syncPayment: (storeId, reference, transactionId) =>
      authRequest<SubscriptionPayment>(storePath(storeId, `/subscription/payments/${encodeURIComponent(reference)}/sync`), {
        method: 'POST',
        body: { transactionId },
      }),
    paySimulated: (storeId, input) =>
      authRequest<SimulatedPaymentResult>(storePath(storeId, '/subscription/simulated-payments'), {
        method: 'POST',
        body: input,
      }),
    checkout: (storeId, input) =>
      authRequest<CheckoutResult>(storePath(storeId, '/subscription/checkout'), { method: 'POST', body: input }),
  }
}
