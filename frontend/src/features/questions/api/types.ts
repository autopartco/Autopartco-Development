import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Preguntas sobre un producto (`ProductQuestionController`). Las respondidas las ve cualquiera; las pendientes,
 * solo su autor (`mine`). El servidor decide qué se muestra y qué se acepta.
 */

/** Respuesta del almacén. */
export type QuestionAnswer = Schemas['ProductQuestionResponseAnswer']

/** `author`: «Ana P.» (nombre + inicial del apellido). `answer`: `null` si está pendiente (solo la ve su autor). `mine`: la hizo quien consulta. */
export type ProductQuestion = Schemas['ProductQuestionResponse']

export type QuestionsPage = Schemas['PageResponseProductQuestionResponse']

export interface QuestionsQuery {
  page: number
  /** Búsqueda en el texto de las preguntas (máx. 80 caracteres). */
  q?: string
  size?: number
}

export interface QuestionsService {
  /** `GET /marketplace/products/{id}/questions?page&size&q`. 400 `QUESTION_QUERY_INVALID`. Con sesión incluye las propias pendientes. */
  list(productId: string, query: QuestionsQuery): Promise<QuestionsPage>
  /** `POST …/questions {question}`. 400 `QUESTION_INVALID`/`QUESTION_CONTACT_NOT_ALLOWED`, 429 `QUESTION_RATE_LIMITED`. */
  ask(productId: string, question: string): Promise<ProductQuestion>
  /** `DELETE …/questions/{qid}`. 404 `QUESTION_NOT_FOUND`, 409 `QUESTION_ALREADY_ANSWERED`. */
  remove(productId: string, questionId: string): Promise<void>
}
