import type { QuestionsService } from './types'

let servicePromise: Promise<QuestionsService> | undefined

/** Implementación HTTP; la implementación se descarga bajo demanda. */
export function getQuestionsService(): Promise<QuestionsService> {
  servicePromise ??=
    import('./http/http-questions-service').then((module) => module.createHttpQuestionsService())
  return servicePromise
}
