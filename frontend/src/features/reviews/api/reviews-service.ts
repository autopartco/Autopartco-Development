import type { ReviewsService } from './types'

let servicePromise: Promise<ReviewsService> | undefined

/** Implementación HTTP; la implementación se descarga bajo demanda. */
export function getReviewsService(): Promise<ReviewsService> {
  servicePromise ??=
    import('./http/http-reviews-service').then((module) => module.createHttpReviewsService())
  return servicePromise
}
