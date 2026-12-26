import { DiscardChangesDialog } from '@/components/common/discard-changes-dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useCloseGuard } from '@/lib/use-close-guard'
import type { Promotion, PromotionAudience } from '../api/promotion-types'
import type { PromotionConfig } from '../lib/promotion-config'
import { PromotionForm } from './promotion-form'

interface PromotionSheetProps {
  config: PromotionConfig
  open: boolean
  onOpenChange: (open: boolean) => void
  promotion: Promotion | undefined
  /** Audiencia con la que abre una promoción nueva (p. ej. desde un segmento de clientes). */
  initialAudience?: PromotionAudience
}

/** Alta y edición de una promoción en un panel lateral (`Sheet`). */
export function PromotionSheet({ config, open, onOpenChange, promotion, initialAudience }: PromotionSheetProps) {
  const guard = useCloseGuard(() => onOpenChange(false))
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? onOpenChange(true) : guard.requestClose())}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="p-4 pr-16">
          <SheetTitle className="text-block-title">{promotion ? 'Editar promoción' : 'Nueva promoción'}</SheetTitle>
          <SheetDescription>
            {promotion ? 'Cambia el descuento, las fechas o a quién se muestra.' : 'Define el descuento, cuándo corre y quién lo ve.'}
          </SheetDescription>
        </SheetHeader>
        {/* key: cada apertura (o cambio de promoción) parte de un formulario limpio. */}
        <PromotionForm
          key={promotion?.id ?? `nueva-${initialAudience ?? ''}`}
          config={config}
          promotion={promotion}
          initialAudience={initialAudience}
          onDone={() => onOpenChange(false)}
          onCancel={guard.requestClose}
          onDirtyChange={guard.setDirty}
        />
        <DiscardChangesDialog guard={guard} />
      </SheetContent>
    </Sheet>
  )
}
