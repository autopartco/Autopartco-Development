import type { ReactNode } from 'react'
import { ReceiptTextIcon } from 'lucide-react'
import { formatCOP } from '@/lib/format'
import { PageHeader } from '@/components/common/workspace-header'
import type { PendingCheckout } from '@/lib/pending-checkout'
import { monthsLabel } from './model'

export function Summary({ rows }: { rows: { label: string; value: ReactNode; strong?: boolean }[] }) {
  return (
    <dl className="grid w-full grid-cols-[auto_1fr] border-t border-ap-line text-left text-sm">
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="border-b border-ap-line py-2.5 pr-4 text-ap-muted">{row.label}</dt>
          <dd className={row.strong ? 'ap-price border-b border-ap-line py-2.5 text-right text-lg text-ap-ink' : 'min-w-0 border-b border-ap-line py-2.5 text-right break-all text-ap-ink tabular-nums'}>{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="flex w-full flex-col-reverse gap-2 sm:flex-row">{children}</div>
}

/** Lo que se envió a Wompi mientras no hay respuesta del servidor (el monto real lo confirma el servidor). */
export function CheckoutSummary({ checkout }: { checkout: PendingCheckout }) {
  return (
    <Summary
      rows={[
        { label: 'Plan', value: checkout.planName },
        { label: 'Meses', value: monthsLabel(checkout.months) },
        { label: 'Referencia', value: <span className="ap-ref">{checkout.reference}</span> },
        { label: 'Total', value: formatCOP(checkout.amountInCents / 100), strong: true },
      ]}
    />
  )
}

export function TransactionNote({ id }: { id: string }) {
  return (
    <p className="flex items-start gap-2 text-left text-xs text-ap-muted">
      <ReceiptTextIcon className="mt-px size-4 shrink-0" aria-hidden />
      <span>
        Transacción de Wompi: <span className="ap-ref break-all text-ap-ink">{id}</span>. Compártela con soporte si necesitas ayuda.
      </span>
    </p>
  )
}

export function ResultCard({
  indicator,
  title,
  description,
  busy,
  children,
}: {
  indicator?: ReactNode
  title: string
  description: ReactNode
  busy?: boolean
  children: ReactNode
}) {
  return (
    <section aria-busy={busy || undefined} className="flex flex-col items-start gap-6 border-t-2 border-ap-graphite pt-6">
      {indicator}
      <PageHeader label="Pago del plan" title={title} description={description} className="mb-0 w-full sm:mb-0" />
      {children}
    </section>
  )
}
