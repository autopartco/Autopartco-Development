import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { CircleCheckIcon, FlaskConicalIcon } from 'lucide-react'
import { Container } from '@/components/common/page-header'
import { Button } from '@/components/ui/button'
import { formatCOP } from '@/lib/format'
import type { BuyerOrderDto } from '../../api/types'
import { OrderSalesList } from '../../components/order-sales-list'
import { formatOrderDate, statusLabel } from '../../lib/labels'
import type { OrderResultSummary } from '../../lib/order-result-store'

/** Recibo de un pedido SIMULATED recién creado (desarrollo local). */
export function ReceiptView({ summary, full }: { summary: OrderResultSummary; full?: BuyerOrderDto }) {
  const simulatedPayment = summary.payment.method.startsWith('SIMULATED')

  return (
    <Container className="py-6 sm:py-8">
      <title>{`Pedido #${summary.orderNumber} | Autopartco`}</title>

      <section
        aria-labelledby="pedido-titulo"
        className="flex flex-col gap-4 rounded-xl border border-ap-success/30 bg-ap-success-soft p-5 sm:flex-row sm:items-start sm:gap-5 sm:p-6"
      >
        <CircleCheckIcon className="size-8 shrink-0 text-ap-success" aria-hidden />
        <div className="flex min-w-0 flex-col gap-2">
          <p className="ap-index">Pedido confirmado</p>
          <h1 id="pedido-titulo" className="text-page-title text-ap-ink">
            ¡Pago aprobado!
          </h1>
          <p className="text-ap-ink">
            Tu número de pedido es <strong className="font-mono font-semibold">#{summary.orderNumber}</strong>. Las tiendas ya recibieron tu compra.
          </p>
        </div>
      </section>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-4">
          <h2 className="text-block-title text-ap-ink">Lo que compraste</h2>
          <OrderSalesList sales={summary.sales} />
        </div>

        <aside className="flex flex-col gap-5 rounded-xl border border-ap-line bg-ap-white p-5" aria-label="Detalle del pago y la entrega">
          <section className="flex flex-col gap-3">
            <h2 className="text-block-title text-ap-ink">Pago</h2>
            <p className="ap-price text-2xl text-ap-ink">{formatCOP(summary.total)}</p>
            <dl className="flex flex-col divide-y divide-ap-line border-y border-ap-line text-sm">
              <Row label="Estado" value={`${statusLabel(summary.payment.status)} · pedido ${statusLabel(summary.status).toLowerCase()}`} />
              <Row label="Método" value={summary.payment.methodName} />
              <Row label="Fecha" value={<span className="tabular-nums">{formatOrderDate(summary.payment.paidAt ?? summary.createdAt)}</span>} />
              <Row label="Referencia" value={<span className="ap-ref break-all">{summary.payment.reference}</span>} />
            </dl>
            {simulatedPayment ? (
              <p className="flex items-start gap-2 rounded-md border border-ap-info/25 bg-ap-info-soft px-3 py-2.5 text-xs text-ap-ink">
                <FlaskConicalIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>Pago de demostración: no se realizó ningún cobro real.</span>
              </p>
            ) : null}
          </section>

          {full ? (
            <section className="flex flex-col gap-2 border-t border-ap-line pt-5">
              <h2 className="text-block-title text-ap-ink">Entrega en</h2>
              <address className="text-sm not-italic text-ap-ink">
                {full.deliveryAddress.addressLine}
                {full.deliveryAddress.addressComplement ? `, ${full.deliveryAddress.addressComplement}` : ''}
                <br />
                {full.deliveryAddress.city}, {full.deliveryAddress.department}
                {full.deliveryAddress.postalCode ? ` · ${full.deliveryAddress.postalCode}` : ''}
              </address>
            </section>
          ) : (
            <p className="border-t border-ap-line pt-5 text-xs text-ap-muted">
              Por tu privacidad, la dirección de entrega no se guarda en este dispositivo y solo se muestra justo después de pagar.
            </p>
          )}

          <div className="flex flex-col gap-2 border-t border-ap-line pt-5">
            <Button nativeButton={false} render={<Link to="/mis-pedidos" />}>
              Ver mis pedidos
            </Button>
            <Button variant="outline" nativeButton={false} render={<Link to="/buscar" />}>
              Seguir comprando
            </Button>
            <Button variant="ghost" nativeButton={false} render={<Link to="/" />}>
              Ir al inicio
            </Button>
          </div>
        </aside>
      </div>
    </Container>
  )
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
      <dt className="shrink-0 text-ap-muted">{label}</dt>
      <dd className="min-w-0 text-ap-ink sm:text-right">{value}</dd>
    </div>
  )
}
