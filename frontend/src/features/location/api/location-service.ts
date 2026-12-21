import type { LocationService } from './types'

/**
 * La implementación HTTP se carga bajo demanda.
 */
let servicePromise: Promise<LocationService> | undefined

export function getLocationService(): Promise<LocationService> {
  servicePromise ??=
    import('./http/http-location-service').then((module) => module.createHttpLocationService())
  return servicePromise
}
