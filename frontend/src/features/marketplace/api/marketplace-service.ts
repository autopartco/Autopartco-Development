import type { MarketplaceService } from './types'

/** Implementación HTTP cargada bajo demanda para no engordar el bundle inicial. */
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

let servicePromise: Promise<MarketplaceService> | undefined

export function getMarketplaceService(): Promise<MarketplaceService> {
  servicePromise ??=
    import('./http/http-service').then((module) => module.createHttpMarketplaceService(apiBaseUrl))
  return servicePromise
}
