import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { TriangleAlertIcon } from 'lucide-react'
import { ErrorState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { PaymentRejectedPanel } from '../../components/payment-rejected-panel'
import type { CheckoutProblem } from '../../lib/checkout-errors'

interface ProblemViewProps {
  problem: CheckoutProblem
  onAdjust: () => void
  onRemove: () => void
  onRetry: () => void
  onTryAnotherMethod: () => void
}

export function ProblemView({ problem, onAdjust, onRemove, onRetry, onTryAnotherMethod }: ProblemViewProps) {
  switch (problem.kind) {
    case 'rejected':
      return <PaymentRejectedPanel amount={problem.amount} onTryAnotherMethod={onTryAnotherMethod} />
    case 'stock':
      return (
        <ProblemText title="Algunos repuestos tienen menos unidades de las que pediste" body="No se cobró nada. Ajusta las cantidades a lo disponible y vuelve a pagar.">
          <Button type="button" onClick={onAdjust}>
            Ajustar cantidades
          </Button>
        </ProblemText>
      )
    case 'gone':
      return (
        <ProblemText title="Algunos repuestos ya no están disponibles" body="No se cobró nada. Quítalos del carrito para continuar con el resto.">
          <Button type="button" onClick={onRemove}>
            Quitar del carrito
          </Button>
        </ProblemText>
      )
    case 'changed':
      return <ProblemText title="Un precio cambió mientras pagabas" body="Revisa el resumen e inténtalo de nuevo. No se cobró nada." />
    case 'duplicate':
      return (
        <ProblemText title="Este pedido ya se está procesando" body="Revisa tus pedidos antes de volver a pagar. Si no aparece, recarga la página e inténtalo de nuevo.">
          <Button variant="outline" nativeButton={false} render={<Link to="/mis-pedidos" />}>
            Ver mis pedidos
          </Button>
        </ProblemText>
      )
    case 'method':
      return <ProblemText title="Ese método de pago ya no está disponible" body="Actualizamos las opciones de pago. Elige una y vuelve a pagar; no se cobró nada." />
    case 'invalid':
      return <ProblemText title="No pudimos procesar tu pedido" body={problem.message} />
    case 'unavailable':
      return <ErrorState title="No pudimos completar el pago" description="Hubo un problema de conexión o del servidor. Si reintentas, no se cobrará dos veces." onRetry={onRetry} />
    default:
      return null
  }
}

function ProblemText({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-start gap-2 font-semibold text-ap-danger">
        <TriangleAlertIcon className="mt-0.5 size-5 shrink-0" aria-hidden />
        {title}
      </p>
      <p className="max-w-prose text-sm text-ap-ink">{body}</p>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  )
}
