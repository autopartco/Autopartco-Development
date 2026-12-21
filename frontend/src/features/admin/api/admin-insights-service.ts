import type { AdminInsightsService } from './insights-types'

let servicePromise: Promise<AdminInsightsService> | undefined

/** Auditoría y estadísticas de plataforma. Implementación HTTP. */
export function getAdminInsightsService(): Promise<AdminInsightsService> {
  servicePromise ??=
    import('./http/http-admin-insights-service').then((module) => module.createHttpAdminInsightsService())
  return servicePromise
}
