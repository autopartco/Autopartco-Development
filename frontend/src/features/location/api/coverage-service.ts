import type { CoverageService } from './types'

/** Versión del aviso de privacidad que acepta quien se inscribe (sección «Avisos de cobertura»). */
export const WAITLIST_CONSENT_VERSION = '2026-12-21'

let servicePromise: Promise<CoverageService> | undefined

/** Mismo origen de datos que el marketplace; cada implementación se carga bajo demanda. */
export function getCoverageService(): Promise<CoverageService> {
  servicePromise ??=
    import('./http/http-coverage-service').then((module) => module.createHttpCoverageService())
  return servicePromise
}
