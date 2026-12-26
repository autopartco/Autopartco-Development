import { initSession } from '../session-store'
import type { AuthService } from './types'

let servicePromise: Promise<AuthService> | undefined

/**
 * Servicio de cuentas contra la API; la implementación se descarga bajo demanda.
 */
export function getAuthService(): Promise<AuthService> {
  servicePromise ??= (
    import('./http/http-auth-service').then((module) => module.createHttpAuthService())
  ).then(async (service) => {
    await initSession(() => service.restore())
    return service
  })
  return servicePromise
}
