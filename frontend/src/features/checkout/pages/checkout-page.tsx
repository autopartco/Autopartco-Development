import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { Loader2Icon, ShoppingCartIcon } from 'lucide-react'
import { Container, PageIntro } from '@/components/common/page-header'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/hooks'
import { setSession } from '@/features/auth/session-store'
import { formatCOP } from '@/lib/format'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { cn } from '@/lib/utils'
import { getCheckoutService } from '../api/checkout-service'
import type { PaymentMethodCode, PlaceOrderRequestDto, SimulatedOutcome, WompiCheckoutDto } from '../api/types'
import { AddressSelector } from '../components/address-selector'
import { CheckoutSummary, PayButton, type LineIssue } from '../components/checkout-summary'
import { PaymentMethodPicker } from '../components/payment-method-picker'
import { focusMethodPicker } from '../lib/method-picker'
import { classifyCheckoutError, leftNothingBehind, lineKey, type CheckoutProblem } from '../lib/checkout-errors'
import { clearCart, removeCartLines, setCartLineQuantity, useCartLines } from '../lib/cart-source'
import { checkoutPath, orderResultPath } from '../lib/paths'
import { saveOrderResult } from '../lib/order-result-store'
import { isSafeCheckoutUrl, savePendingOrderPayment } from '../lib/order-payment'
import { useSessionReady } from '../lib/use-session-ready'
import { CheckoutSkeleton, Step, type StepState } from './checkout-parts/checkout-step'
import { ProblemView } from './checkout-parts/problem-view'
import { useAddresses, useCheckoutOptions } from './checkout-parts/use-checkout-data'

const CRUMBS = [{ label: 'Inicio', to: '/' }, { label: 'Carrito', to: '/carrito' }, { label: 'Pagar' }]

export default function CheckoutPage() {
  const ready = useSessionReady()
  const session = useSession()
  if (!ready) return <CheckoutSkeleton />
  if (!session) return <Navigate to="/ingresar" replace state={{ from: checkoutPath() }} />
  return <CheckoutView />
}

function CheckoutView() {
  const navigate = useNavigate()
  const lines = useCartLines()
  const addresses = useAddresses()
  const options = useCheckoutOptions()

  const [selectedId, setSelectedId] = useState<string>()
  const [chosenMethod, setMethod] = useState<PaymentMethodCode>()
  const [outcome, setOutcome] = useState<SimulatedOutcome>('APPROVED')
  const place = useSubmitOnce(async (input: PlaceOrderRequestDto) => (await getCheckoutService()).placeOrder(input))
  const busy = place.pending
  /** `receipt`: pedido SIMULATED creado; `redirect`: saliendo hacia Wompi. */
  const [placed, setPlaced] = useState<'receipt' | 'redirect'>()
  const [problem, setProblem] = useState<CheckoutProblem>()
  const [addressNotice, setAddressNotice] = useState<string>()
  // Una por intento de compra: se conserva en reintentos ambiguos (red, 5xx) para que el servidor no cobre dos veces.
  const requestId = useRef<string>(crypto.randomUUID())
  const problemRef = useRef<HTMLDivElement>(null)

  const addressId = addresses.data.find((address) => address.id === selectedId)?.id ?? (addresses.data.find((address) => address.isDefault) ?? addresses.data[0])?.id
  const total = useMemo(() => lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0), [lines])
  const busyNow = busy || placed !== undefined
  const methods = options.data?.methods ?? []
  // El método elegido solo vale si el servidor lo sigue ofreciendo; si no, el primero de la lista.
  const method = methods.find((item) => item.code === chosenMethod)?.code ?? methods[0]?.code
  const provider = options.data?.provider

  const issues = useMemo(() => {
    const map = new Map<string, LineIssue>()
    if (problem?.kind === 'stock') for (const item of problem.items) map.set(lineKey(item), { kind: 'stock', available: item.available })
    if (problem?.kind === 'gone') for (const item of problem.items) map.set(lineKey(item), { kind: 'gone' })
    return map
  }, [problem])

  useEffect(() => {
    if (problem) problemRef.current?.focus()
  }, [problem])

  /**
   * WOMPI (§2.2): guarda el pedido, vacía el carrito y lleva el navegador a la URL firmada sin tocarla.
   * Una repetición sin enlace (el pedido ya no se puede pagar) abre la página de resultado.
   */
  const goToGateway = useCallback(
    (checkout: WompiCheckoutDto) => {
      savePendingOrderPayment({ orderId: checkout.orderId, orderNumber: checkout.orderNumber, reference: checkout.payment.reference, lines })
      // Un pedido cancelado liberó los repuestos: el carrito se conserva para volver a intentarlo.
      if (checkout.status !== 'CANCELLED') clearCart()
      if (isSafeCheckoutUrl(checkout.payment.checkoutUrl)) {
        setPlaced('redirect')
        window.location.assign(checkout.payment.checkoutUrl)
      } else {
        setPlaced('receipt')
        navigate(orderResultPath(checkout.orderId))
      }
    },
    [lines, navigate],
  )

  const pay = useCallback(async () => {
    if (placed || !addressId || !method || lines.length === 0) return
    setProblem(undefined)
    setAddressNotice(undefined)
    // ÚNICA escritura de la página: el pedido se crea al pulsar «Pagar»; el candado evita el doble envío.
    const result = await place.run({
      clientRequestId: requestId.current,
      addressId,
      paymentMethod: method,
      simulatedOutcome: provider === 'SIMULATED' ? outcome : null,
      items: lines.map(({ productId, branchId, quantity }) => ({ productId, branchId, quantity })),
    })
    if (result.status === 'ok') {
      if (result.value.kind === 'redirect') {
        goToGateway(result.value.checkout)
        return
      }
      const order = result.value.order
      setPlaced('receipt')
      saveOrderResult(order)
      clearCart()
      navigate(orderResultPath(order.orderId), { state: { order } })
    } else if (result.status === 'error') {
      const next = classifyCheckoutError(result.error)
      if (next.kind === 'unauthorized') {
        setSession(undefined)
        navigate('/ingresar', { replace: true, state: { from: checkoutPath() } })
        return
      }
      if (leftNothingBehind(next)) requestId.current = crypto.randomUUID()
      if (next.kind === 'address') {
        setSelectedId(undefined)
        setAddressNotice('No encontramos esa dirección. Elige otra o agrega una nueva.')
        addresses.reload()
        document.getElementById('paso-01')?.scrollIntoView({ block: 'center' })
      } else {
        if (next.kind === 'method') {
          setMethod(undefined)
          options.reload()
        }
        setProblem(next)
      }
    }
  }, [addressId, addresses, goToGateway, lines, method, navigate, options, outcome, place, placed, provider])

  function adjustQuantities() {
    if (problem?.kind !== 'stock') return
    for (const item of problem.items) {
      if (item.available > 0) setCartLineQuantity(item, item.available)
      else removeCartLines([item])
    }
    setProblem(undefined)
  }

  function removeUnavailable() {
    if (problem?.kind !== 'gone') return
    removeCartLines(problem.items)
    setProblem(undefined)
  }

  if (placed) {
    return (
      <Container className="py-16">
        <p role="status" className="mx-auto flex max-w-md items-center justify-center gap-2 text-center text-ap-ink">
          <Loader2Icon className="size-5 shrink-0 animate-spin text-ap-muted" aria-hidden />
          {placed === 'redirect' ? 'Te estamos llevando a Wompi para completar el pago…' : 'Abriendo el estado de tu pedido…'}
        </p>
      </Container>
    )
  }

  if (lines.length === 0) {
    return (
      <Container className="py-6 sm:py-8">
        <title>Pagar | Autopartco</title>
        <PageIntro crumbs={CRUMBS} label="Pagar" title="Tu carrito está vacío" />
        <EmptyState icon={<ShoppingCartIcon />} title="No hay repuestos para pagar" description="Busca el repuesto que necesitas y agrégalo al carrito para continuar.">
          <Button nativeButton={false} render={<Link to="/buscar" />}>
            Buscar repuestos
          </Button>
        </EmptyState>
      </Container>
    )
  }

  const blockedReason = !addressId
    ? 'Elige o agrega una dirección de entrega para continuar.'
    : options.status === 'loading'
      ? 'Cargando los métodos de pago…'
      : !method
        ? 'Los pagos no están disponibles en este momento. Inténtalo de nuevo en unos minutos.'
        : undefined
  // Una sola opción real (pasarela): no hay nada que elegir, se usa implícitamente. Con SIMULATED se conserva el selector de resultado.
  const singleMethod = options.status === 'ready' && methods.length === 1 && provider !== 'SIMULATED'
  const paymentNote = singleMethod
    ? method === 'WOMPI'
      ? 'Pagas en Wompi con tarjeta, PSE, Nequi o Bancolombia y vuelves aquí al terminar.'
      : 'Pagas en una pasarela segura y vuelves a Autopartco al terminar.'
    : undefined
  const canPay = Boolean(addressId) && Boolean(method) && !busyNow
  const addressState: StepState =
    addressNotice ? 'error' : addresses.status === 'loading' ? 'loading' : addressId ? 'complete' : 'pending'
  const paymentState: StepState =
    options.status === 'error' || problem?.kind === 'method' || problem?.kind === 'rejected'
      ? 'error'
      : options.status === 'loading'
        ? 'loading'
        : method
          ? 'complete'
          : 'pending'

  return (
    <Container className="py-6 pb-32 sm:py-8 lg:pb-12">
      <title>Pagar | Autopartco</title>
      <PageIntro crumbs={CRUMBS} label="Pagar" title="Confirma tu pedido" />

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-8">
          {problem ? (
            <div
              ref={problemRef}
              tabIndex={-1}
              role={problem.kind === 'unavailable' ? undefined : 'alert'}
              className={cn('rounded-xl outline-none', problem.kind !== 'unavailable' && 'border border-ap-danger/30 bg-ap-danger-soft p-4 sm:p-5')}
            >
              <ProblemView problem={problem} onAdjust={adjustQuantities} onRemove={removeUnavailable} onRetry={pay} onTryAnotherMethod={() => {
                setProblem(undefined)
                focusMethodPicker()
              }} />
            </div>
          ) : null}

          <ol className="flex flex-col gap-8">
            <Step number="01" title="Dirección de entrega" state={addressState}>
              <AddressSelector
                status={addresses.status}
                addresses={addresses.data}
                selectedId={addressId}
                notice={addressNotice}
                disabled={busyNow}
                onSelect={(id) => {
                  setSelectedId(id)
                  setAddressNotice(undefined)
                }}
                onCreated={(address) => {
                  addresses.add(address)
                  setSelectedId(address.id)
                  setAddressNotice(undefined)
                }}
                onRetry={addresses.reload}
              />
            </Step>
            {singleMethod ? null : (
              <Step number="02" title="Pago" state={paymentState}>
                <PaymentMethodPicker
                  status={options.status}
                  options={options.data}
                  method={method}
                  outcome={outcome}
                  disabled={busyNow}
                  onMethodChange={setMethod}
                  onOutcomeChange={setOutcome}
                  onRetry={options.reload}
                />
              </Step>
            )}
          </ol>
        </div>

        <div className="lg:sticky lg:top-[calc(var(--header-h)+1rem)]">
          <CheckoutSummary lines={lines} issues={issues} total={total} canPay={canPay} busy={busyNow} onPay={pay} blockedReason={blockedReason} stepLabel={singleMethod ? 'Paso 02 · Confirmar' : 'Paso 03 · Confirmar'} paymentNote={paymentNote} />
        </div>
      </div>

      {/* Barra de pago fija en móvil: el botón del resumen queda lejos al final de la página. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ap-line-strong bg-ap-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="mx-auto flex max-w-lg flex-col gap-1.5">
          <PayButton total={total} canPay={canPay} busy={busyNow} onPay={pay} />
          {blockedReason ? (
            <p className="text-center text-xs text-ap-muted">{blockedReason}</p>
          ) : (
            <>
              {paymentNote ? <p className="text-center text-xs text-ap-muted">{paymentNote}</p> : null}
              <p className="text-center text-xs text-ap-muted">
                Total informativo <span className="tabular-nums">{formatCOP(total)}</span> · lo confirma Autopartco al pagar
              </p>
            </>
          )}
        </div>
      </div>
    </Container>
  )
}

