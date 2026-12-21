import type { AdminOpsService } from './ops-types'

let servicePromise: Promise<AdminOpsService> | undefined

/** Planes y catálogo maestro. Implementación HTTP. */
export function getAdminOpsService(): Promise<AdminOpsService> {
  servicePromise ??=
    import('./http/http-admin-ops-service').then((module) => module.createHttpAdminOpsService())
  return servicePromise
}
