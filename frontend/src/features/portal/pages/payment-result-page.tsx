import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { loadPendingCheckout } from '@/lib/pending-checkout'
import { PortalHeader } from '../layout/portal-header'
import { BUTTON, safeTransactionId } from './payment-result/model'
import { PendingResult } from './payment-result/pending-result'
import { Actions, ResultCard, TransactionNote } from './payment-result/result-parts'

/**
 * `/portal/pago/resultado?id=…&env=…`: a donde Wompi devuelve tras pagar la suscripción. Lee el
 * cobro pendiente guardado antes de redirigir y consulta su estado al servidor.
 */
export default function PaymentResultPage() {
  const [params] = useSearchParams()
  const [checkout] = useState(loadPendingCheckout)
  const transactionId = safeTransactionId(params.get('id'))

  return (
    <div className="min-h-svh bg-ap-white">
      <PortalHeader innerClassName="mx-auto w-full max-w-3xl px-4 sm:px-6 lg:px-6" />
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-lg px-4 py-8 outline-none sm:px-6 sm:py-12">
        <title>Resultado del pago | Autopartco</title>
        {checkout ? (
          <PendingResult checkout={checkout} transactionId={transactionId} />
        ) : (
          <ResultCard
            title="No encontramos el pago en esta pestaña"
            description="Si acabas de pagar, revisa la sección Plan de tu almacén: la confirmación puede tardar unos minutos en reflejarse."
          >
            {transactionId ? <TransactionNote id={transactionId} /> : null}
            <Actions>
              <Button className={BUTTON} nativeButton={false} render={<Link to="/portal" />}>
                Ir a mis almacenes
              </Button>
            </Actions>
          </ResultCard>
        )}
      </main>
    </div>
  )
}
