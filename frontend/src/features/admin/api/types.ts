import type { components } from '@/lib/api-schema'
import type { Page } from '@/features/portal/api/types'
import type { StoreApplicationStatus } from '@/features/seller/api/types'

type Schemas = components['schemas']

/**
 * Contrato de `backend/.../operations/storeverification/StoreVerificationController`
 * (`/api/v1/admin/store-applications`, solo `ROLE_ROOT`). El frontend solo muestra lo que
 * devuelve el servidor: la autorización y el estado final de la solicitud son del backend.
 */

/** `core.organization.ApplicationDocumentType`. */
export type ApplicationDocumentType = 'IDENTITY_DOCUMENT' | 'RUT' | 'LEGAL_REPRESENTATIVE_ID' | 'CERTIFICATE_OF_EXISTENCE'

/** `StoreApplicationResponse.Document`. */
export type ApplicationDocument = Schemas['StoreverificationStoreApplicationResponseDocument']

/** Lo que la UI usa de `core.billing.PlanResponse` (subconjunto a propósito: `code` y `name`). */
export type ApplicationPlan = Pick<Schemas['PlanResponse'], 'code' | 'name'>

/** `StoreApplicationResponse.Reviewer`: cuenta ROOT que decidió la solicitud. */
export type ApplicationReviewer = Schemas['StoreApplicationResponseReviewer']

/**
 * `operations.storeverification.StoreApplicationResponse`. `applicantEmail` es `null` en el listado general si la
 * cuenta solicitante fue eliminada; `reviewer`, si sigue pendiente o la cuenta revisora ya no existe.
 */
export type StoreApplication = Omit<Schemas['StoreverificationStoreApplicationResponse'], 'plan' | 'selectedPlan'> & {
  plan: ApplicationPlan
  selectedPlan: ApplicationPlan
}

/** `GET /admin/store-applications?status=&page=&size=` (página desde 1, `size` máx. 100). */
export interface ApplicationListQuery {
  /** Sin estado = todas. */
  status?: StoreApplicationStatus
  page: number
  size: number
}

/** `core.organization.StoreApplicationReviewRequest` (`notes` máx. 2000 caracteres). */
export type ReviewInput = Schemas['StoreApplicationReviewRequest']

export const REVIEW_NOTES_MAX = 2000

export interface AdminApplicationService {
  readonly simulated: boolean
  /** `GET /admin/store-applications/pending`. */
  pending(): Promise<StoreApplication[]>
  /**
   * `GET /admin/store-applications`: listado paginado (pendientes más antiguas primero; luego revisadas
   * por fecha de revisión descendente). 400 `INVALID_APPLICATION_STATUS` si el estado no existe.
   */
  listApplications(query: ApplicationListQuery): Promise<Page<StoreApplication>>
  /** `PATCH /admin/store-applications/{id}/review`. Devuelve la solicitud ya revisada. */
  review(applicationId: string, input: ReviewInput): Promise<StoreApplication>
  /** `GET /admin/store-applications/{id}/documents/{documentId}` (binario). */
  downloadDocument(applicationId: string, document: ApplicationDocument): Promise<Blob>
}
