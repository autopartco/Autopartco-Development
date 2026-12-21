import { useState } from 'react'
import { CornerDownRightIcon, EyeOffIcon, MessageSquareTextIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StarRating } from '@/features/marketplace/components/reviews/star-rating'
import { aspectCopy, aspectRank, formatRating, relativeDate } from '@/features/marketplace/lib/review-labels'
import { getReviewPortalService } from '../../api/review-service'
import type { PortalReview } from '../../api/review-types'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { StatusBadge } from '@/components/common/status-badge'
import { usePortal } from '../../context'
import { focusMain } from '../../hooks'
import { formatDateTime } from '../../lib/labels'
import { invalidatePortalReviews } from '../../lib/reviews'

import { ReplyEditor } from './reply-editor'
import { typeOf } from './model'

export function ReviewItem({ review, canReply, repliedFilter }: { review: PortalReview; canReply: boolean; repliedFilter: boolean }) {
  const { storeId } = usePortal()
  const [editing, setEditing] = useState(false)
  const [confirmingRemoval, setConfirmingRemoval] = useState(false)
  const kind = review.type === 'STORE' ? 'store' : 'product'
  const scored = Object.entries(review.aspects).toSorted(([a], [b]) => aspectRank(kind, a) - aspectRank(kind, b))

  // Con el filtro «Sin responder», la reseña sale de la lista al responderla: el foco vuelve al contenido.
  const saved = () => {
    setEditing(false)
    if (repliedFilter) focusMain()
  }

  return (
    <li className="flex flex-col gap-3 py-5">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StarRating value={review.rating} />
          <span className="text-sm font-semibold text-ap-ink">{review.author}</span>
          <time dateTime={review.createdAt} title={formatDateTime(review.createdAt)} className="text-sm text-ap-muted">
            {relativeDate(review.createdAt)}
          </time>
          {review.hidden ? (
            <StatusBadge tone="warning">
              <EyeOffIcon aria-hidden className="mr-1 size-3.5" />
              Oculta por Autopartco
            </StatusBadge>
          ) : null}
        </div>
        <h3 className="text-sm font-semibold text-ap-ink">
          {review.type === 'PRODUCT' ? <span className="break-words">{review.productName ?? 'Producto'}</span> : 'Reseña del almacén'}
          <span className="sr-only"> ({formatRating(review.rating)} de 5)</span>
        </h3>
      </div>

      {review.hidden ? <p className="text-sm text-ap-muted">No se muestra al público ni cuenta en tu promedio.</p> : null}
      {review.comment ? <p className="max-w-prose text-sm break-words whitespace-pre-line text-ap-ink">{review.comment}</p> : <p className="text-sm text-ap-muted">Sin comentario, solo calificación.</p>}

      {scored.length > 0 ? (
        <ul aria-label="Categorías calificadas" className="flex flex-wrap gap-1.5">
          {scored.map(([code, value]) => (
            <li key={code} className="rounded-sm border border-ap-line bg-ap-paper px-2 py-0.5 text-xs text-ap-muted">
              {aspectCopy(kind, code).label}: <span className="font-semibold text-ap-ink tabular-nums">{value}/5</span>
            </li>
          ))}
        </ul>
      ) : null}

      {editing ? (
        <ReplyEditor review={review} initial={review.reply?.text ?? ''} onClose={() => setEditing(false)} onSaved={saved} />
      ) : review.reply ? (
        <div className="flex max-w-prose flex-col gap-2 rounded-md border border-ap-line border-l-4 border-l-ap-graphite bg-ap-paper p-3">
          <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-ap-ink">
            <CornerDownRightIcon aria-hidden className="size-3.5" />
            Tu respuesta
            <time dateTime={review.reply.repliedAt} className="font-normal text-ap-muted">
              {relativeDate(review.reply.repliedAt)}
            </time>
          </p>
          <p className="text-sm break-words whitespace-pre-line text-ap-ink">{review.reply.text}</p>
          {canReply ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="h-11 px-3" aria-label={`Editar tu respuesta a ${review.author}`} onClick={() => setEditing(true)}>
                Editar
              </Button>
              <Button variant="ghost" className="h-11 px-3 text-ap-danger" aria-label={`Borrar tu respuesta a ${review.author}`} onClick={() => setConfirmingRemoval(true)}>
                Borrar
              </Button>
            </div>
          ) : null}
        </div>
      ) : canReply ? (
        <div>
          <Button variant="outline" className="h-11 px-4" aria-label={`Responder a ${review.author}`} onClick={() => setEditing(true)}>
            <MessageSquareTextIcon aria-hidden />
            Responder
          </Button>
        </div>
      ) : (
        <p className="text-sm text-ap-muted">Sin respuesta todavía.</p>
      )}

      <ConfirmDialog
        open={confirmingRemoval}
        onOpenChange={setConfirmingRemoval}
        title="¿Borrar tu respuesta?"
        description="Dejará de verse en la reseña. Podrás escribir otra cuando quieras."
        confirmLabel="Borrar respuesta"
        destructive
        onConfirm={async () => {
          await (await getReviewPortalService()).removeReply(storeId, typeOf(review), review.id)
          invalidatePortalReviews(storeId)
        }}
      />
    </li>
  )
}
