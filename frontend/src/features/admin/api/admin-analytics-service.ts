import type { AdminAnalyticsService } from './analytics-types'

let servicePromise: Promise<AdminAnalyticsService> | undefined

/** Implementación HTTP. */
export function getAdminAnalyticsService(): Promise<AdminAnalyticsService> {
  servicePromise ??=
    import('./http/http-admin-analytics-service').then((module) => module.createHttpAdminAnalyticsService())
  return servicePromise
}
