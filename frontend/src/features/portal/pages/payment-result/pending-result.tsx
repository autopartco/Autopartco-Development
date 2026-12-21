import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { RotateCwIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatCOP } from '@/lib/format'
import { PaymentStatusIndicator } from '@/components/common/payment-status-indicator'
import type { PendingCheckout } from '@/lib/pending-checkout'
import { QueryError } from '../../components/query-boundary'
import { formatDate } from '../../lib/labels'
import { BUTTON, monthsLabel, storePath, viewOf } from './model'
import { Actions, CheckoutSummary, ResultCard, Summary, TransactionNote } from './result-parts'
import { usePaymentStatus } from './use-payment-status'

export function PendingResult({ checkout, transactionId }: { checkout: PendingCheckout; transactionId?: string }) {
  const [round, setRound] = useState(0)
  const phase = usePaymentStatus(checkout, transactionId, round)
  const view = viewOf(phase, checkout)
  const planPath = storePath(checkout.storeId, 'plan')

  function retry() {
    setRound((value) => value + 1)
  }


  let details: ReactNode
  let actions: ReactNode
  switch (phase.kind) {
    case 'approved': {
      const { payment } = phase
      details = (
        <Summary
          rows={[
            { label: 'Plan', value: payment.planName || checkout.planName },
            { label: 'Meses pagados', value: monthsLabel(payment.months || checkout.months) },
            ...(payment.periodEndsAt ? [{ label: 'Vigente hasta', value: formatDate(payment.periodEndsAt) }] : []),
            { label: 'Referencia', value: <span className="ap-ref">{payment.reference}</span> },
            { label: 'Total pagado', value: formatCOP(payment.amountCop), strong: true },
          ]}
        />
      )
      actions = (
        <Actions>
          <Button variant="outline" className={BUTTON} nativeButton={false} render={<Link to={storePath(checkout.storeId, 'inicio')} />}>
            Ir al panel
          </Button>
          <Button className={BUTTON} nativeButton={false} render={<Link to={planPath} />}>
            Ir a mi plan
          </Button>
        </Actions>
      )
      break
    }
    case 'failed':
      details = (
        <Summary
          rows={[
            { label: 'Plan', value: phase.payment.planName || checkout.planName },
            { label: 'Referencia', value: <span className="ap-ref">{phase.payment.reference}</span> },
          ]}
        />
      )
      actions = (
        <Actions>
          <Button variant="outline" className={BUTTON} nativeButton={false} render={<Link to={storePath(checkout.storeId, 'inicio')} />}>
            Ir al panel
          </Button>
          <Button className={BUTTON} nativeButton={false} render={<Link to={planPath} />}>
            Intentar de nuevo
          </Button>
        </Actions>
      )
      break
    case 'timeout':
      details = <CheckoutSummary checkout={checkout} />
      actions = (
        <Actions>
          <Button variant="outline" className={BUTTON} nativeButton={false} render={<Link to={planPath} />}>
            Ir a mi plan
          </Button>
          <Button className={BUTTON} onClick={retry}>
            <RotateCwIcon aria-hidden />
            Volver a verificar
          </Button>
        </Actions>
      )
      break
    case 'error':
      details = <QueryError error={phase.error} what="el estado del pago" onRetry={retry} className="w-full text-left" />
      actions = (
        <Actions>
          <Button variant="outline" className={BUTTON} nativeButton={false} render={<Link to={planPath} />}>
            Ir a mi plan
          </Button>
        </Actions>
      )
      break
    case 'checking':
      details = <CheckoutSummary checkout={checkout} />
      actions = null
      break
  }

  return (
    <ResultCard
      indicator={view.indicator ? <PaymentStatusIndicator state={view.indicator} label={view.announce} /> : null}
      title={view.title}
      description={view.description}
      busy={phase.kind === 'checking'}
    >
      {details}
      {transactionId && phase.kind !== 'approved' ? <TransactionNote id={transactionId} /> : null}
      {actions}
    </ResultCard>
  )
}
