import type { AdminReviewService } from './review-types'

let servicePromise: Promise<AdminReviewService> | undefined

/** Moderación de reseñas. Implementación HTTP. */
export function getAdminReviewService(): Promise<AdminReviewService> {
  servicePromise ??=
    import('./http/http-admin-review-service').then((module) => module.createHttpAdminReviewService())
  return servicePromise
}
