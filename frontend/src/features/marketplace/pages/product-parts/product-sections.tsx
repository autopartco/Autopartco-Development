import { useState } from 'react'
import { InfoIcon } from 'lucide-react'
import { SectionHeader } from '@/components/common/section-header'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useSession } from '@/features/auth/hooks'
import { ReviewDialog } from '@/features/reviews/components/review-dialog'
import { useAnsweredQuestionCount } from '@/features/questions/hooks'
import { pluralize } from '@/lib/format'
import type { Product } from '../../api/types'
import { UniversalTag } from '../../components/product-meta'
import { ReviewHighlights } from '../../components/reviews/review-highlights'
import { StarRating } from '../../components/reviews/star-rating'
import { useProductReviewEligibility, useReviewSummary } from '../../hooks'
import { formatRating } from '../../lib/review-labels'

export function CompatibilityTable({ product }: { product: Product }) {
  return (
    <section className="flex scroll-mt-24 flex-col gap-3">
      <SectionHeader title={product.universal ? 'Compatibilidad universal' : 'Vehículos compatibles'} className="mb-0 sm:mb-0" />
      {product.universal ? (
        <p className="flex flex-wrap items-center gap-2 border-y border-ap-line py-3 text-sm text-ap-ink">
          <UniversalTag />
          Sirve para cualquier marca y modelo.
        </p>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Vehículos para los que aplica ${product.name}`}>
          <Table className="min-w-[24rem]">
            <TableHeader>
              <TableRow>
                <TableHead>Marca</TableHead>
                <TableHead>Modelo</TableHead>
                <TableHead>Versión</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {product.vehicleRules.map((rule) => (
                <TableRow key={`${rule.makeId}:${rule.modelId ?? ''}:${rule.versionId ?? ''}`}>
                  <TableCell className="font-medium">{rule.makeName}</TableCell>
                  <TableCell>{rule.modelName ?? <span className="text-ap-muted">Todos los modelos</span>}</TableCell>
                  <TableCell>
                    {rule.modelName ? (rule.versionLabel ?? <span className="text-ap-muted">Todas las versiones</span>) : <span className="text-ap-muted">Todas</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {/*
       * Honestidad: el catálogo todavía no informa si cada compatibilidad está
       * confirmada por catálogo, declarada por la tienda o inferida. Lo decimos.
       */}
      <p className="flex items-start gap-2 text-sm text-ap-muted">
        <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Compatibilidad publicada por la tienda; aún no indicamos si está confirmada por catálogo. Confirma la referencia
          antes de comprar: algunas piezas cambian según el motor o la versión.
        </span>
      </p>
    </section>
  )
}

export function Specifications({ product }: { product: Product }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <SectionHeader title="Especificaciones" className="mb-0 sm:mb-0" />
      <dl className="flex flex-col divide-y divide-ap-line border-y border-ap-line">
        {product.specifications.map((spec) => (
          <div key={spec.label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5 text-sm">
            <dt className="text-ap-muted">{spec.label}</dt>
            <dd className="font-medium text-ap-ink">{spec.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Bajo el título: estrellas, promedio, enlace a las opiniones e insignias. Sin opiniones no se dibuja nada. */
export function ProductRatingLine({ productId }: { productId: string }) {
  const summary = useReviewSummary({ type: 'product', id: productId }).data
  if (!summary || summary.average === undefined || summary.count <= 0) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ap-muted">
        <StarRating value={summary.average} />
        <span className="font-semibold text-ap-ink tabular-nums">{formatRating(summary.average)}</span>
        <a href="#opiniones" className="inline-flex min-h-6 items-center underline-offset-4 hover:text-ap-red hover:underline">
          {pluralize(summary.count, 'opinión', 'opiniones')}
        </a>
      </p>
      <ReviewHighlights kind="product" highlights={summary.highlights} />
    </div>
  )
}

/** «N preguntas respondidas» junto al título, con enlace a la sección. Sin respondidas no se dibuja nada. */
export function AnsweredQuestionsLink({ productId }: { productId: string }) {
  const session = useSession()
  const answered = useAnsweredQuestionCount(productId, session?.user.email)
  if (!answered) return null
  return (
    <p className="text-sm text-ap-muted">
      <a href="#preguntas" className="inline-flex min-h-6 items-center underline-offset-4 hover:text-ap-red hover:underline">
        {pluralize(answered, 'pregunta respondida', 'preguntas respondidas')}
      </a>
    </p>
  )
}

/** «Califica este producto» solo si el servidor dice que la persona con sesión compró y recibió el repuesto. */
export function RateProductAction({ productId, productName }: { productId: string; productName: string }) {
  const session = useSession()
  const eligibility = useProductReviewEligibility(productId, session?.user.email).data
  const [open, setOpen] = useState(false)
  const orderIds = eligibility?.eligibleOrderIds ?? []
  const existingId = eligibility?.existingReviewId
  if (orderIds.length === 0 && !existingId) return null
  return (
    <div className="flex flex-col items-start gap-2 rounded-xl border border-ap-line-strong bg-ap-white p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-ap-ink">
        {existingId ? 'Ya opinaste sobre este repuesto. Puedes editar tu reseña cuando quieras.' : 'Recibiste este repuesto. Tu opinión ayuda a otros compradores a elegir mejor.'}
      </p>
      <Button className="shrink-0" onClick={() => setOpen(true)}>
        {existingId ? 'Editar mi reseña' : 'Califica este producto'}
      </Button>
      {open ? (
        <ReviewDialog
          open
          onOpenChange={setOpen}
          target={{ type: 'product', id: productId }}
          targetName={productName}
          orders={orderIds.map((id) => ({ id, label: `Pedido ${id.slice(0, 8).toUpperCase()}` }))}
          existing={existingId ? { id: existingId, editableUntil: eligibility?.editableUntil } : undefined}
        />
      ) : null}
    </div>
  )
}
