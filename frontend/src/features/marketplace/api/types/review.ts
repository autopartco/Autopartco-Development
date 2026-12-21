/** Reseñas de un producto o de un almacén (mismas formas; solo cambian los códigos de categoría). */
export interface ReviewTarget {
  type: 'product' | 'store'
  id: string
}

/** Código de categoría del servidor (`ProductAspect` / `StoreAspect`); el texto vive en `lib/review-labels`. */
export type ReviewAspectCode = string

export interface ReviewAspectSummary {
  aspect: ReviewAspectCode
  /** Promedio con un decimal. */
  average: number
  count: number
}

/** Resumen público de reseñas visibles. `average` es `undefined` sin reseñas. */
export interface ReviewSummary {
  average?: number
  count: number
  /** Reseñas por estrella: índice 0 = 1 estrella … índice 4 = 5 estrellas. */
  distribution: [number, number, number, number, number]
  aspects: ReviewAspectSummary[]
  /** Categorías destacadas (insignias); el servidor ya aplicó el mínimo y el umbral. */
  highlights: ReviewAspectCode[]
}

export interface ReviewReply {
  text: string
  repliedAt: string
}

export interface Review {
  id: string
  rating: number
  comment?: string
  aspects: Record<ReviewAspectCode, number>
  /** «Ana P.»: nombre + inicial del apellido. */
  author: string
  verified: boolean
  createdAt: string
  updatedAt: string
  reply?: ReviewReply
}

export interface ReviewPage {
  items: Review[]
  page: number
  totalPages: number
  total: number
}

export type ReviewSort = 'recent' | 'highest' | 'lowest'

export interface ReviewListQuery {
  page: number
  sort: ReviewSort
  /** Solo reseñas de esta calificación (1–5). */
  stars?: number
  withComment: boolean
}

/** Qué puede hacer la persona con sesión con un producto (`GET /products/{id}/reviews/eligibility`). */
export interface ProductReviewEligibility {
  eligibleOrderIds: string[]
  existingReviewId?: string
  editableUntil?: string
}

/** Igual que el del producto (`GET /stores/{id}/reviews/eligibility`): la reseña vigente es la del pedido entregado más reciente. */
export type StoreReviewEligibility = ProductReviewEligibility
