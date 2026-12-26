import type { AdminQuestionService } from './question-types'

let servicePromise: Promise<AdminQuestionService> | undefined

/** Moderación de preguntas. Implementación HTTP. */
export function getAdminQuestionService(): Promise<AdminQuestionService> {
  servicePromise ??=
    import('./http/http-admin-question-service').then((module) => module.createHttpAdminQuestionService())
  return servicePromise
}
