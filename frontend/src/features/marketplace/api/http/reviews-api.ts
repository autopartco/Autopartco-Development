import { apiRequest } from '@/lib/api'
import type { PageResponseDto, ProductReviewEligibilityDto, ReviewResponseDto, ReviewSummaryDto } from '../dto'
import type { MarketplaceService } from '../types'
import type { HttpContext } from './context'
import { PATHS } from './paths'
import { reviewsBase, toReview, toReviewSummary } from './store-mappers'

export function createReviewsApi(ctx: HttpContext): Pick<MarketplaceService, 'getReviewSummary' | 'listReviews' | 'getProductReviewEligibility' | 'getReviewEligibility'> {
  const { get, bearer } = ctx

  return {
    async getReviewSummary(target) {
      return toReviewSummary(await get<ReviewSummaryDto>(`${reviewsBase(target)}/summary`))
    },

    async listReviews(target, query) {
      const params = new URLSearchParams({ page: String(query.page), size: '10', sort: query.sort })
      if (query.stars !== undefined) params.set('stars', String(query.stars))
      if (query.withComment) params.set('withComment', 'true')
      const dto = await get<PageResponseDto<ReviewResponseDto>>(`${reviewsBase(target)}?${params}`)
      return { items: dto.items.map(toReview), page: dto.page, totalPages: dto.totalPages, total: dto.total }
    },

    async getProductReviewEligibility(productId) {
      const token = await bearer()
      if (!token) return { eligibleOrderIds: [] }
      const dto = await apiRequest<ProductReviewEligibilityDto>(`${reviewsBase({ type: 'product', id: productId })}/eligibility`, { token })
      return {
        eligibleOrderIds: dto.eligibleOrderIds ?? [],
        existingReviewId: dto.existingReviewId ?? undefined,
        editableUntil: dto.editableUntil ?? undefined,
      }
    },

    async getReviewEligibility(storeId) {
      const token = await bearer()
      if (!token) return { eligibleOrderIds: [] }
      const dto = await apiRequest<ProductReviewEligibilityDto>(`${PATHS.storeReviews(storeId)}/eligibility`, { token })
      return {
        eligibleOrderIds: dto.eligibleOrderIds ?? [],
        existingReviewId: dto.existingReviewId ?? undefined,
        editableUntil: dto.editableUntil ?? undefined,
      }
    },
  }
}
