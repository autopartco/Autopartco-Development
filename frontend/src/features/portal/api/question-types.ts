import type { components } from '@/lib/api-schema'
import type { Page } from './types'

type Schemas = components['schemas']

/**
 * Preguntas sobre los productos del almacén en el portal (`StoreQuestionsController`). El servidor limita el
 * alcance: dueño y equipo con permisos, o colaboradores de una sucursal con el producto. Sin alcance responde 403.
 */

export type PortalQuestionAnswer = Schemas['QuestionAnswerView']

/** `author`: «Ana P.» (nombre + inicial del apellido). `hidden`: la ocultó Autopartco; el motivo no se expone. */
export type PortalQuestion = Schemas['PortalQuestion']

export interface PortalQuestionQuery {
  /** `false` = sin responder, `true` = respondidas, ausente = todas. */
  answered?: boolean
  branchId?: string
  page: number
}

export interface QuestionPortalService {
  /** `GET /stores/{id}/questions?answered&branchId&page`. */
  list(storeId: string, query: PortalQuestionQuery): Promise<Page<PortalQuestion>>
  /** `GET /stores/{id}/questions/summary`: preguntas visibles sin responder en el alcance de quien consulta. */
  pendingCount(storeId: string): Promise<number>
  /** `PUT /stores/{id}/questions/{qid}/answer {text}` (máx. 1000, sin datos de contacto). 404 `QUESTION_NOT_FOUND`. */
  answer(storeId: string, questionId: string, text: string): Promise<PortalQuestion>
  /** `DELETE /stores/{id}/questions/{qid}/answer`. */
  removeAnswer(storeId: string, questionId: string): Promise<void>
}
