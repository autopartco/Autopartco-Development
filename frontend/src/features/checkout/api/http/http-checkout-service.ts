import { authRequest } from '@/lib/auth-request'
import { getAnonymousSessionId } from '@/lib/anonymous-session'
import type { BuyerOrderDto, CheckoutOptionsDto, CheckoutService, OrderPaymentDto, PlaceOrderRequestDto, WompiCheckoutDto } from '../types'

/**
 * La respuesta de WOMPI (`202`/`200`) trae `payment.checkoutUrl` y no trae `sales`; la de SIMULATED
 * (`201`/`200`) es el recibo completo. Se distinguen por la forma porque `apiRequest` no expone el código.
 */
function isWompiCheckout(value: BuyerOrderDto | WompiCheckoutDto): value is WompiCheckoutDto {
  return !Array.isArray((value as Partial<BuyerOrderDto>).sales) && typeof value.payment === 'object' && value.payment !== null && 'checkoutUrl' in value.payment
}

const paymentPath = (orderId: string) => `/me/orders/${encodeURIComponent(orderId)}/payment`

/**
 * Checkout contra el backend (`marketplace/checkout/MarketplaceOrderController` y
 * `OrderPaymentController`). El cuerpo lleva solo ids y cantidades: el precio, el stock y el
 * estado del pago los decide el servidor.
 */
export function createHttpCheckoutService(): CheckoutService {
  return {
    simulated: false,
    async options() {
      return authRequest<CheckoutOptionsDto>('/marketplace/checkout-options')
    },
    async placeOrder(input: PlaceOrderRequestDto) {
      const body = await authRequest<BuyerOrderDto | WompiCheckoutDto>('/marketplace/orders', {
        method: 'POST',
        body: {
          clientRequestId: input.clientRequestId,
          addressId: input.addressId,
          paymentMethod: input.paymentMethod,
          simulatedOutcome: input.simulatedOutcome ?? null,
          anonymousId: getAnonymousSessionId(),
          items: input.items.map(({ productId, branchId, quantity }) => ({ productId, branchId, quantity })),
        },
      })
      return isWompiCheckout(body) ? { kind: 'redirect', checkout: body } : { kind: 'receipt', order: body }
    },
    async paymentStatus(orderId) {
      return authRequest<OrderPaymentDto>(paymentPath(orderId))
    },
    async syncPayment(orderId, transactionId) {
      return authRequest<OrderPaymentDto>(`${paymentPath(orderId)}/sync`, { method: 'POST', body: { transactionId } })
    },
  }
}
