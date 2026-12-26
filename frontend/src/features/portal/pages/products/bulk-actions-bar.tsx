import { DollarSignIcon, EyeIcon, EyeOffIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ProductBulkAction } from '../../api/types'
import { BULK_DELETE_LIMIT_TEXT, BULK_MAX } from '../../lib/product-bulk'

interface BulkActionsBarProps {
  count: number
  busy: boolean
  bulkBusy: ProductBulkAction | undefined
  tooMany: boolean
  tooManyToDelete: boolean
  canPublish: boolean
  canUpdate: boolean
  canDelete: boolean
  onPublish: (action: 'PUBLISH' | 'UNPUBLISH') => void
  onPrice: () => void
  onDelete: () => void
  onClear: () => void
}

export function BulkActionsBar({ count, busy, bulkBusy, tooMany, tooManyToDelete, canPublish, canUpdate, canDelete, onPublish, onPrice, onDelete, onClear }: BulkActionsBarProps) {
  return (
    <div
      role="region"
      aria-label="Acciones para los productos seleccionados"
      className="sticky top-2 z-20 flex flex-col gap-3 rounded-md border border-ap-line-strong border-l-2 border-l-ap-graphite bg-ap-white p-3 shadow-overlay sm:flex-row sm:flex-wrap sm:items-center"
    >
      <p className="text-sm font-semibold text-ap-ink" aria-live="polite">
        {count} {count === 1 ? 'producto seleccionado' : 'productos seleccionados'}
        {tooMany ? <span className="block font-normal text-ap-muted">Puedes aplicar acciones a {BULK_MAX} productos a la vez. Quita algunos de la selección.</span> : null}
        {!tooMany && canDelete && tooManyToDelete ? <span className="block font-normal text-ap-muted">{BULK_DELETE_LIMIT_TEXT}</span> : null}
      </p>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        {canPublish ? (
          <>
            <Button variant="outline" className="h-11 px-4" disabled={busy || tooMany} onClick={() => onPublish('PUBLISH')}>
              <EyeIcon aria-hidden />
              {bulkBusy === 'PUBLISH' ? 'Publicando…' : 'Publicar'}
            </Button>
            <Button variant="outline" className="h-11 px-4" disabled={busy || tooMany} onClick={() => onPublish('UNPUBLISH')}>
              <EyeOffIcon aria-hidden />
              {bulkBusy === 'UNPUBLISH' ? 'Retirando…' : 'Retirar'}
            </Button>
          </>
        ) : null}
        {canUpdate ? (
          <Button variant="outline" className="h-11 px-4" disabled={busy || tooMany} onClick={() => onPrice()}>
            <DollarSignIcon aria-hidden />
            Ajustar precio
          </Button>
        ) : null}
        {canDelete ? (
          <Button variant="destructive" className="h-11 px-4" disabled={busy || tooMany || tooManyToDelete} onClick={() => onDelete()}>
            <Trash2Icon aria-hidden />
            Eliminar
          </Button>
        ) : null}
        <Button variant="ghost" className="h-11 px-4" disabled={busy} onClick={() => onClear()}>
          Quitar selección
        </Button>
      </div>
    </div>
  )
}
