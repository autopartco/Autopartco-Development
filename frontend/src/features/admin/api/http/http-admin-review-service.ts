import { authRequest } from '@/lib/auth-request'
import type { Page } from '@/features/portal/api/types'
import type { AdminReview, AdminReviewService } from '../review-types'

const id = (value: string) => encodeURIComponent(value)

/** `ReviewAdminController`: `/admin/reviews`. */
export function createHttpAdminReviewService(): AdminReviewService {
  return {
    list(query) {
      const params = new URLSearchParams({ page: String(query.page), size: '20' })
      if (query.hidden !== undefined) params.set('hidden', String(query.hidden))
      if (query.type) params.set('type', query.type)
      return authRequest<Page<AdminReview>>(`/admin/reviews?${params}`)
    },
    hide: (type, reviewId, reason) => authRequest<AdminReview>(`/admin/reviews/${type}/${id(reviewId)}/hide`, { method: 'POST', body: { reason } }),
    unhide: (type, reviewId) => authRequest<AdminReview>(`/admin/reviews/${type}/${id(reviewId)}/unhide`, { method: 'POST' }),
  }
}
