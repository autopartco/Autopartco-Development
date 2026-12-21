import type { Review, ReviewTarget } from '@/features/marketplace/api/types'
import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Contrato de reseñas del comprador (`PendingReviewsController`, `ProductReviewController`, `StoreReviewController`).
 * Todo lo decide el servidor: elegibilidad, ventana de edición y límites.
 */

/** `GET /account/reviews/pending`: algo por calificar de un pedido entregado. */
export type PendingReview = Schemas['PendingReview']

/** `image`: miniatura de la imagen principal. `reviewId`: reseña vigente, para editarla. */
export type PendingProduct = Schemas['PendingReviewProduct']

/** Lo que el comprador escribe. `aspects`: código de categoría → 1–5, solo las que puntuó. */
export interface ReviewDraft {
  rating: number
  comment?: string
  aspects: Record<string, number>
}

export interface ReviewsService {
  /** `true` con la fuente `mock`. */
  readonly simulated: boolean
  pending(): Promise<PendingReview[]>
  /** 403 `REVIEW_NOT_ELIGIBLE`, 409 `REVIEW_ALREADY_EXISTS` / `REVIEW_NOT_ALLOWED`, 400 `REVIEW_*`, 429 `REVIEW_RATE_LIMITED`. */
  create(target: ReviewTarget, orderId: string, draft: ReviewDraft): Promise<Review>
  /** Solo el autor y dentro de 30 días: si no, 409 `REVIEW_EDIT_WINDOW_CLOSED`. */
  update(target: ReviewTarget, reviewId: string, draft: ReviewDraft): Promise<Review>
  /** Quita la propia reseña (sin ventana de tiempo). */
  discard(target: ReviewTarget, reviewId: string): Promise<void>
  /** Reseña propia para precargar el formulario: `GET .../reviews/mine` (en el almacén, con `?orderId=`). 404 `REVIEW_NOT_FOUND`. */
  mine(target: ReviewTarget, orderId?: string): Promise<Review>
}
