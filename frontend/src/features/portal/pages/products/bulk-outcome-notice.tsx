import { CircleCheckIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BULK_DONE, skipReason } from '../../lib/product-bulk'
import type { BulkOutcome } from './model'

/** Resumen persistente de la última acción masiva: cuántos cambiaron y cuáles se omitieron y por qué. */
export function BulkOutcomeNotice({ outcome, onDismiss }: { outcome: BulkOutcome; onDismiss: () => void }) {
  const { action, result, names } = outcome
  const done = BULK_DONE[action]
  return (
    <div role="status" className="flex flex-col gap-2 rounded-md border border-ap-success/30 bg-ap-success-soft p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-start gap-2 font-semibold text-ap-ink">
          <CircleCheckIcon className="mt-0.5 size-4 shrink-0 text-ap-success" aria-hidden />
          {result.affected} {result.affected === 1 ? done.one : done.many}
          {result.skipped.length > 0 ? ` · ${result.skipped.length} sin cambios` : ''}.
        </p>
        <Button variant="ghost" size="icon" className="size-10 shrink-0 pointer-coarse:size-11" aria-label="Cerrar resumen" onClick={onDismiss}>
          <XIcon aria-hidden />
        </Button>
      </div>
      {result.skipped.length > 0 ? (
        <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto pl-6 text-ap-ink">
          {result.skipped.map((item) => (
            <li key={item.productId}>
              <span className="font-medium">{names.get(item.productId) ?? 'Producto'}</span>: {skipReason(item.code)}.
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
