import { Link } from 'react-router'
import { ClockIcon, InfoIcon } from 'lucide-react'
import { getCheckoutService } from '@/features/checkout/api/checkout-service'
import { formatPaymentDeadline, isSafeCheckoutUrl } from '@/features/checkout/lib/order-payment'
import { orderResultPath } from '@/features/checkout/lib/paths'
import { Button } from '@/components/ui/button'
import { useAsync } from '@/lib/use-async'

/**
 * Aviso de un pedido sin pago aprobado (§7). El texto de un `CANCELLED` depende del pago
 * (`GET /me/orders/{id}/payment`): vencido o aprobado tarde. Si la consulta falla, se usa el del vencimiento.
 */
export function UnpaidOrderNotice({ orderId, orderStatus: code }: { orderId: string; orderStatus: string }) {
  const payment = useAsync(`portal:buyer-order-payment:${orderId}`, async () => (await getCheckoutService()).paymentStatus(orderId))
  const data = payment.status === 'success' ? payment.data : undefined
  const checkoutUrl = isSafeCheckoutUrl(data?.checkoutUrl) ? data.checkoutUrl : undefined

  if (code === 'AWAITING_PAYMENT') {
    const deadline = formatPaymentDeadline(data?.expiresAt ?? null)
    return (
      <div
        role="status"
        aria-busy={payment.status === 'loading' || undefined}
        className="mb-8 flex flex-col gap-3 rounded-xl border border-ap-warning/30 bg-ap-warning-soft p-4 text-sm text-ap-ink sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5">
          <ClockIcon className="mt-0.5 size-5 shrink-0 text-ap-warning" aria-hidden />
          <p>
            <strong className="font-semibold">Pago pendiente.</strong>{' '}
            {deadline ? `Completa el pago antes de las ${deadline} para confirmar tu pedido.` : 'Completa el pago para confirmar tu pedido.'}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          <Button variant="outline" className="bg-ap-white" nativeButton={false} render={<Link to={orderResultPath(orderId)} />}>
            Ver estado del pago
          </Button>
          {checkoutUrl ? <Button onClick={() => window.location.assign(checkoutUrl)}>Ir a pagar</Button> : null}
        </div>
      </div>
    )
  }

  const late = data?.status === 'APPROVED'
  return (
    <div role="status" className="mb-8 flex items-start gap-2.5 rounded-xl border border-ap-line bg-ap-paper p-4 text-sm text-ap-ink">
      <InfoIcon className="mt-0.5 size-5 shrink-0 text-ap-muted" aria-hidden />
      <p>
        <strong className="font-semibold">Cancelado: pago no completado.</strong>{' '}
        {late
          ? 'Recibimos tu pago después de cancelar el pedido. Te contactaremos para devolverte el dinero.'
          : 'No recibimos el pago a tiempo y liberamos los repuestos. No se hizo ningún cobro.'}
      </p>
    </div>
  )
}
