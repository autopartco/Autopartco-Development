import type { PortalReview, PortalReviewType } from '../../api/review-types'

export const REPLY_MAX = 1000

export const TYPE_FILTERS: { value: '' | PortalReviewType; label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'store', label: 'Del almacén' },
  { value: 'product', label: 'De productos' },
]
/** Valor de `?tipo=` en la URL para cada tipo. */
export const TYPE_PARAM: Record<'' | PortalReviewType, string> = { '': '', store: 'almacen', product: 'productos' }

export function typeOf(review: PortalReview): PortalReviewType {
  return review.type === 'STORE' ? 'store' : 'product'
}
