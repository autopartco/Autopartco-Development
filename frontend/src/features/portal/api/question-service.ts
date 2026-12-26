import type { QuestionPortalService } from './question-types'

let servicePromise: Promise<QuestionPortalService> | undefined

/** Preguntas del portal. Implementación HTTP. */
export function getQuestionPortalService(): Promise<QuestionPortalService> {
  servicePromise ??=
    import('./http/http-question-service').then((module) => module.createHttpQuestionPortalService())
  return servicePromise
}
