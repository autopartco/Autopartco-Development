import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useMediaQuery } from '@/lib/use-media-query'
import { COPY } from './review-dialog-parts/review-copy'
import { ReviewBody } from './review-dialog-parts/review-body'
import type { ReviewDialogProps } from './review-dialog-parts/review-dialog-types'

export type { ExistingReview, ReviewOrderOption, ReviewOutcome } from './review-dialog-parts/review-dialog-types'

/**
 * Hoja inferior en móvil y diálogo desde `sm`. El contenido se monta al abrir, así que el formulario siempre
 * empieza limpio (o con la reseña existente).
 */
export function ReviewDialog(props: ReviewDialogProps) {
  const wide = useMediaQuery('(min-width: 40rem)')
  const { open, onOpenChange, target, targetName, existing } = props
  const copy = COPY[target.type]
  const title = existing ? `${copy.edit} ${targetName}` : `${copy.create} ${targetName}`
  const description = 'Solo califican quienes recibieron su pedido. Tu nombre se muestra como «Ana P.»; nunca tu correo.'

  const body = <ReviewBody key={`${target.type}:${target.id}:${existing?.id ?? 'nueva'}`} {...props} onClose={() => onOpenChange(false)} />

  return wide ? (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-block-title text-ap-ink">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  ) : (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[92svh] gap-4 overflow-y-auto rounded-t-2xl p-5">
        <SheetHeader className="p-0 pr-10">
          <SheetTitle className="text-block-title text-ap-ink">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        {body}
      </SheetContent>
    </Sheet>
  )
}
