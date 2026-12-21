import type { BenefitsService } from './types'

let servicePromise: Promise<BenefitsService> | undefined

/** Implementación HTTP; la implementación se descarga bajo demanda. */
export function getBenefitsService(): Promise<BenefitsService> {
  servicePromise ??=
    import('./http/http-benefits-service').then((module) => module.createHttpBenefitsService())
  return servicePromise
}
