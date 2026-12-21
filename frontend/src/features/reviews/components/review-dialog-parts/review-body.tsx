import { FormAlert } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAsync } from '@/lib/use-async'
import { getReviewsService } from '../../api/reviews-service'
import { reviewErrorMessage } from '../../lib/errors'
import { EDIT_WINDOW_MS } from './review-copy'
import type { ReviewDialogProps } from './review-dialog-types'
import { ReviewForm } from './review-form'

/**
 * Al editar, precarga la reseña propia desde el servidor (`GET …/reviews/mine`; en el almacén, la del pedido).
 * Si el llamador ya trae `existing.initial`, lo usa tal cual.
 */
export function ReviewBody(props: ReviewDialogProps & { onClose: () => void }) {
  const { existing, target, orders, onClose } = props
  const orderId = target.type === 'store' ? orders?.[0]?.id : undefined
  const needsLoad = Boolean(existing) && !existing?.initial
  const mine = useAsync(`review-mine:${needsLoad ? '' : 'none:'}${target.type}:${target.id}:${orderId ?? ''}`, async () =>
    needsLoad ? (await getReviewsService()).mine(target, orderId) : undefined,
  )

  if (!existing || !needsLoad) return <ReviewForm {...props} />
  if (mine.status === 'error') {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert title={reviewErrorMessage(mine.error, 'No pudimos cargar tu reseña. Inténtalo de nuevo.')} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-11 px-4" onClick={mine.retry}>
            Reintentar
          </Button>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </div>
    )
  }
  if (!mine.data || mine.isStale) {
    // Sin datos todavía (o llegando los de otra clave): se muestra la carga.
    return (
      <div className="flex flex-col gap-3" role="status">
        <span className="sr-only">Cargando tu reseña</span>
        <Skeleton aria-hidden className="h-10 w-48" />
        <Skeleton aria-hidden className="h-32 w-full" />
      </div>
    )
  }
  const review = mine.data
  const created = new Date(review.createdAt).getTime()
  const editableUntil = existing.editableUntil ?? (Number.isNaN(created) ? undefined : new Date(created + EDIT_WINDOW_MS).toISOString())
  return (
    <ReviewForm
      {...props}
      existing={{ ...existing, editableUntil, initial: { rating: review.rating, comment: review.comment, aspects: review.aspects } }}
    />
  )
}
