import type { ReviewTarget } from '@/features/marketplace/api/types'
import type { ReviewDraft } from '../../api/types'

export type ReviewOutcome = 'created' | 'updated' | 'discarded'

export interface ReviewOrderOption {
  id: string
  label: string
}

export interface ExistingReview {
  id: string
  /** Fin de la ventana de 30 días para editar (`ProductReviewEligibility.editableUntil`). */
  editableUntil?: string
  /** Lo que ya escribió, si se conoce; si no, el diálogo lo carga con `GET …/reviews/mine`. */
  initial?: ReviewDraft
}

export interface ReviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: ReviewTarget
  /** Nombre del almacén o del repuesto que se califica. */
  targetName: string
  /** Pedidos con los que se puede calificar (al crear). Con uno solo no se pregunta. */
  orders?: ReviewOrderOption[]
  /** Reseña propia ya publicada: el diálogo edita (o borra) en vez de crear. */
  existing?: ExistingReview
  onDone?: (outcome: ReviewOutcome) => void
}
