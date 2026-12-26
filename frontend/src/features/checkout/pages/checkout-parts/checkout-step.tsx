import type { ReactNode } from 'react'
import { CheckIcon } from 'lucide-react'
import { Container } from '@/components/common/page-header'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** Estado visible de un paso: siempre con texto, nunca solo con color (§4.4). */
export type StepState = 'loading' | 'pending' | 'complete' | 'error'

const STEP_STATE: Record<StepState, { label: string; variant: 'neutral' | 'success' | 'danger' }> = {
  loading: { label: 'Cargando', variant: 'neutral' },
  pending: { label: 'Pendiente', variant: 'neutral' },
  complete: { label: 'Listo', variant: 'success' },
  error: { label: 'Revisar', variant: 'danger' },
}

/** Paso del pago: sección abierta con número, título y estado; sin tarjeta ni hilo decorativo. */
export function Step({ number, title, state, children }: { number: string; title: string; state: StepState; children: ReactNode }) {
  const status = STEP_STATE[state]
  return (
    <li>
      <section aria-labelledby={`paso-${number}`} className="border-t border-ap-graphite pt-4">
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span
            aria-hidden
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-md border font-mono text-xs font-semibold tabular-nums',
              state === 'complete'
                ? 'border-ap-success/40 bg-ap-success-soft text-ap-success'
                : state === 'error'
                  ? 'border-ap-danger bg-ap-danger-soft text-ap-danger'
                  : 'border-ap-line-strong bg-ap-white text-ap-ink',
            )}
          >
            {state === 'complete' ? <CheckIcon className="size-4" /> : number}
          </span>
          <h2 id={`paso-${number}`} className="text-block-title text-ap-ink">
            <span className="sr-only">Paso {Number(number)}: </span>
            {title}
          </h2>
          <Badge variant={status.variant} className="ml-auto">
            {status.label}
          </Badge>
        </div>
        <div className="sm:pl-11">{children}</div>
      </section>
    </li>
  )
}

export function CheckoutSkeleton() {
  return (
    <Container className="py-6 sm:py-8">
      <span className="sr-only" role="status">
        Cargando el pago
      </span>
      <div aria-hidden>
        <Skeleton className="mb-6 h-12 w-72" />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="flex flex-col gap-6">
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
          </div>
          <Skeleton className="h-96 rounded-xl" />
        </div>
      </div>
    </Container>
  )
}
