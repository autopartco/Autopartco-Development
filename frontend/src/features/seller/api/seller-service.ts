import type { SellerApplicationService } from './types'

let servicePromise: Promise<SellerApplicationService> | undefined

/** Implementación HTTP. */
export function getSellerApplicationService(): Promise<SellerApplicationService> {
  servicePromise ??=
    import('./http/http-seller-service').then((module) => module.createHttpSellerApplicationService())
  return servicePromise
}
