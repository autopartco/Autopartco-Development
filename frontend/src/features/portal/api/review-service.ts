import type { ReviewPortalService } from './review-types'

let servicePromise: Promise<ReviewPortalService> | undefined

/** Reseñas del portal. Implementación HTTP. */
export function getReviewPortalService(): Promise<ReviewPortalService> {
  servicePromise ??=
    import('./http/http-review-service').then((module) => module.createHttpReviewPortalService())
  return servicePromise
}
