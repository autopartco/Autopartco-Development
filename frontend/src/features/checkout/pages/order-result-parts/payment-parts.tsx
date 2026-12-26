import type { ReactNode } from 'react'
import { ReceiptTextIcon } from 'lucide-react'
import { Container } from '@/components/common/page-header'
import { PaymentStatusIndicator, type PaymentIndicatorState } from '@/components/common/payment-status-indicator'
import { formatCOP } from '@/lib/format'
import type { OrderPaymentDto } from '../../api/types'
import { formatOrderDate } from '../../lib/labels'

export function ResultShell({
  indicator,
  announce,
  title,
  description,
  busy,
  children,
}: {
  indicator: PaymentIndicatorState
  announce: string
  title: string
  description: string
  busy?: boolean
  children?: ReactNode
}) {
  return (
    <Container className="max-w-2xl py-8 sm:py-12">
      <title>{`${title} | Autopartco`}</title>
      <section
        aria-labelledby="pago-titulo"
        aria-busy={busy || undefined}
        className="flex flex-col items-start gap-6 rounded-xl border border-ap-line bg-ap-white p-5 sm:p-8"
      >
        <div className="flex w-full flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-6">
          <PaymentStatusIndicator state={indicator} label={announce} className="shrink-0" />
          <header className="flex min-w-0 flex-col gap-2">
            <p className="ap-index">Pago del pedido</p>
            <h1 id="pago-titulo" className="text-page-title text-ap-ink">
              {title}
            </h1>
            <p className="text-ap-muted">{description}</p>
          </header>
        </div>
        {children}
      </section>
    </Container>
  )
}

export function PaymentSummary({ payment, orderNumber }: { payment: OrderPaymentDto; orderNumber?: number }) {
  const rows: { label: string; value: ReactNode; strong?: boolean }[] = [
    ...(orderNumber ? [{ label: 'Pedido', value: <span className="font-mono">#{orderNumber}</span> }] : []),
    { label: 'Referencia', value: <span className="font-mono text-xs">{payment.reference}</span> },
    ...(payment.paidAt ? [{ label: 'Pagado el', value: formatOrderDate(payment.paidAt) }] : []),
    { label: 'Total', value: formatCOP(payment.amountInCents / 100), strong: true },
  ]
  return (
    <dl className="flex w-full flex-col divide-y divide-ap-line border-y border-ap-line text-sm">
      {rows.map((row) => (
        <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="shrink-0 text-ap-muted">{row.label}</dt>
          <dd className={row.strong ? 'ap-price ap-num text-lg text-ap-ink' : 'ap-num min-w-0 break-all text-ap-ink'}>{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function TransactionNote({ id }: { id: string }) {
  return (
    <p className="mt-4 flex items-start gap-2 text-left text-xs text-ap-muted">
      <ReceiptTextIcon className="mt-px size-4 shrink-0" aria-hidden />
      <span>
        Transacción de Wompi: <span className="font-mono break-all text-ap-ink">{id}</span>. Compártela con soporte si necesitas ayuda.
      </span>
    </p>
  )
}
