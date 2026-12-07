import type { ReviewResponseDto } from '@/features/marketplace/api/dto'
import type { Review, ReviewTarget } from '@/features/marketplace/api/types'
import type { PendingReview, ReviewDraft, ReviewsService } from '../types'
import { authRequest } from '@/lib/auth-request'

const id = (value: string) => encodeURIComponent(value)

function reviewsBase(target: ReviewTarget): string {
  return `/marketplace/${target.type === 'product' ? 'products' : 'stores'}/${id(target.id)}/reviews`
}

function toReview(dto: ReviewResponseDto): Review {
  return {
    id: dto.id,
    rating: dto.rating,
    comment: dto.comment ?? undefined,
    aspects: dto.aspects ?? {},
    author: dto.author,
    verified: dto.verified,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    reply: dto.reply ?? undefined,
  }
}

/** Sin comentario o sin categorías se omiten: el servidor las trata como «no puntuadas». */
function payload(draft: ReviewDraft) {
  const comment = draft.comment?.trim()
  return { rating: draft.rating, comment: comment || undefined, aspects: Object.keys(draft.aspects).length > 0 ? draft.aspects : undefined }
}

/** `GET /account/reviews/pending` y las rutas de reseñas de producto y de almacén. */
export function createHttpReviewsService(): ReviewsService {
  return {
    simulated: false,
    async pending() {
      return authRequest<PendingReview[]>('/account/reviews/pending')
    },
    async create(target, orderId, draft) {
      return toReview(await authRequest<ReviewResponseDto>(reviewsBase(target), { method: 'POST', body: { orderId, ...payload(draft) } }))
    },
    async update(target, reviewId, draft) {
      return toReview(await authRequest<ReviewResponseDto>(`${reviewsBase(target)}/${id(reviewId)}`, { method: 'PUT', body: payload(draft) }))
    },
    async mine(target, orderId) {
      const query = target.type === 'store' && orderId ? `?orderId=${id(orderId)}` : ''
      return toReview(await authRequest<ReviewResponseDto>(`${reviewsBase(target)}/mine${query}`))
    },
    async discard(target, reviewId) {
      await authRequest<void>(`${reviewsBase(target)}/${id(reviewId)}`, { method: 'DELETE' })
    },
  }
}
