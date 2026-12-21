import type { AdminApplicationService } from './types'

let servicePromise: Promise<AdminApplicationService> | undefined

/** Implementación HTTP. */
export function getAdminApplicationService(): Promise<AdminApplicationService> {
  servicePromise ??=
    import('./http/http-admin-service').then((module) => module.createHttpAdminApplicationService())
  return servicePromise
}
