import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { PackageSearchIcon, RotateCwIcon } from 'lucide-react'
import { Container } from '@/components/common/page-header'
import { EmptyState, ErrorState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { invalidateAsync } from '@/lib/use-async'
import type { BuyerOrderDto } from '../api/types'
import { restoreCartLines } from '../lib/cart-source'
import {
  clearPendingOrderPayment,
  isSafeCheckoutUrl,
  loadPendingOrderPayment,
  orderPaymentKind,
  safeTransactionId,
} from '../lib/order-payment'
import { hasPayment, loadOrderResult, type OrderResultSummary } from '../lib/order-result-store'
import { copyOf, INDICATOR } from './order-result-parts/payment-copy'
import { PaymentSummary, ResultShell, TransactionNote } from './order-result-parts/payment-parts'
import { ReceiptView } from './order-result-parts/receipt-view'
import { useOrderPayment } from './order-result-parts/use-order-payment'

/** Correo público de soporte (`VITE_SUPPORT_EMAIL`); sin él no se inventa ningún destino. */
const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim()

function isOrderFor(value: unknown, id: string): value is BuyerOrderDto {
  return typeof value === 'object' && value !== null && (value as { orderId?: unknown }).orderId === id && Array.isArray((value as { sales?: unknown }).sales)
}

/**
 * `/pedido/:id/resultado`. Con el recibo de un pedido SIMULATED recién creado muestra la confirmación;
 * en cualquier otro caso (vuelta de Wompi, recarga) consulta el estado del pago al servidor. Nunca
 * decide el estado por los parámetros de la redirección: el `id` solo se envía a `sync`.
 */
export default function OrderResultPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const [params] = useSearchParams()
  const transactionId = safeTransactionId(params.get('id'))

  const fromState = (location.state as { order?: unknown } | null)?.order
  const full = isOrderFor(fromState, id) && hasPayment(fromState) ? fromState : undefined
  const summary: OrderResultSummary | undefined = full ?? (transactionId ? undefined : loadOrderResult(id))

  if (summary) return <ReceiptView summary={summary} full={full} />
  return <PaymentStatusView key={id} orderId={id} transactionId={transactionId} />
}

// ------------------------------------------------------------------ estado del pago (WOMPI)
const BUTTON = 'w-full sm:w-auto'

function PaymentStatusView({ orderId, transactionId }: { orderId: string; transactionId?: string }) {
  const navigate = useNavigate()
  const [round, setRound] = useState(0)
  const state = useOrderPayment(orderId, transactionId, round)
  const [pending] = useState(() => loadPendingOrderPayment(orderId))
  const { payment, phase } = state
  const kind = payment ? orderPaymentKind(payment) : undefined

  // Un estado final cambia el pedido: "Mis pedidos" recarga al entrar.
  useEffect(() => {
    if (phase !== 'settled' || !kind) return
    invalidateAsync('portal:buyer-order')
    if (kind === 'approved' || kind === 'late') clearPendingOrderPayment(orderId)
  }, [kind, orderId, phase])

  const recheck = () => setRound((value) => value + 1)

  function backToCart() {
    if (pending) restoreCartLines(pending.lines)
    clearPendingOrderPayment(orderId)
    navigate('/carrito')
  }

  function payAgain(url: string) {
    window.location.assign(url)
  }

  if (phase === 'notFound') {
    return (
      <Container className="py-6 sm:py-8">
        <title>Pedido no encontrado | Autopartco</title>
        <EmptyState icon={<PackageSearchIcon />} title="No encontramos este pedido" description="Puede que el enlace esté incompleto o que el pedido no sea de tu cuenta.">
          <Button nativeButton={false} render={<Link to="/mis-pedidos" />}>
            Ver mis pedidos
          </Button>
        </EmptyState>
      </Container>
    )
  }

  if (!payment) {
    if (phase === 'error' || phase === 'timeout') {
      return (
        <Container className="max-w-lg py-8 sm:py-12">
          <title>Estado del pago | Autopartco</title>
          <ErrorState
            title="No pudimos consultar tu pago"
            description="Esto no significa que el pago haya fallado. Revisa tu conexión y vuelve a verificar en un momento."
            onRetry={recheck}
          />
          {transactionId ? <TransactionNote id={transactionId} /> : null}
        </Container>
      )
    }
    return (
      <ResultShell indicator="pending" announce="Verificando el pago." title="Estamos confirmando tu pago" description="Consultando el estado de tu pago; no cierres esta página." busy>
        {transactionId ? <TransactionNote id={transactionId} /> : null}
      </ResultShell>
    )
  }

  const resolvedKind = kind ?? 'pending'
  const checking = phase === 'checking' && resolvedKind === 'pending'
  const copy = copyOf(resolvedKind, payment, pending?.orderNumber, phase === 'timeout' || phase === 'error')
  const checkoutUrl = isSafeCheckoutUrl(payment.checkoutUrl) ? payment.checkoutUrl : undefined

  let actions: ReactNode
  switch (resolvedKind) {
    case 'approved':
      actions = (
        <>
          <Button variant="outline" className={BUTTON} nativeButton={false} render={<Link to="/buscar" />}>
            Seguir comprando
          </Button>
          <Button className={BUTTON} nativeButton={false} render={<Link to={`/mis-pedidos/${encodeURIComponent(orderId)}`} />}>
            Ver mi pedido
          </Button>
        </>
      )
      break
    case 'late':
      actions = (
        <>
          <Button variant="outline" className={BUTTON} nativeButton={false} render={<Link to={`/mis-pedidos/${encodeURIComponent(orderId)}`} />}>
            Ver mi pedido
          </Button>
          {SUPPORT_EMAIL ? (
            <Button
              className={BUTTON}
              nativeButton={false}
              render={<a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Devolución del pago ${payment.reference}`)}`} />}
            >
              Contactar soporte
            </Button>
          ) : null}
        </>
      )
      break
    case 'rejected':
    case 'voided':
      actions = (
        <>
          <Button variant="outline" className={BUTTON} onClick={backToCart}>
            Volver al carrito
          </Button>
          {checkoutUrl ? (
            <Button className={BUTTON} onClick={() => payAgain(checkoutUrl)}>
              Intentar de nuevo
            </Button>
          ) : null}
        </>
      )
      break
    case 'expired':
    case 'closed':
      actions = (
        <>
          <Button variant="outline" className={BUTTON} nativeButton={false} render={<Link to="/mis-pedidos" />}>
            Ver mis pedidos
          </Button>
          <Button className={BUTTON} onClick={backToCart}>
            Volver al carrito
          </Button>
        </>
      )
      break
    case 'pending':
      actions = (
        <>
          {/* Con `id` en la URL ya hay una transacción en curso: pagar otra vez podría duplicar el cobro. */}
          {checkoutUrl && !transactionId ? (
            <Button variant={checking ? 'default' : 'outline'} className={BUTTON} onClick={() => payAgain(checkoutUrl)}>
              Ir a pagar
            </Button>
          ) : null}
          {checking ? null : (
            <Button className={BUTTON} onClick={recheck}>
              <RotateCwIcon aria-hidden />
              Volver a verificar
            </Button>
          )}
        </>
      )
      break
  }

  return (
    <ResultShell indicator={INDICATOR[resolvedKind]} announce={copy.announce} title={copy.title} description={copy.description} busy={checking}>
      <PaymentSummary payment={payment} orderNumber={pending?.orderNumber} />
      {phase === 'error' && state.error ? (
        <p role="alert" className="text-sm font-medium text-ap-danger">
          No pudimos actualizar el estado. Lo que ves es lo último que confirmó el servidor.
        </p>
      ) : null}
      {transactionId && resolvedKind !== 'approved' ? <TransactionNote id={transactionId} /> : null}
      {actions ? <div className="flex w-full flex-col-reverse gap-2 border-t border-ap-line pt-5 sm:flex-row">{actions}</div> : null}
    </ResultShell>
  )
}
