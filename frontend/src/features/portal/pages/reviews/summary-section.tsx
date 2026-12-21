import { StarIcon } from 'lucide-react'
import { EmptyState } from '@/components/common/states'
import { AspectBars } from '@/features/marketplace/components/reviews/aspect-bars'
import { RatingSummary } from '@/features/marketplace/components/reviews/rating-summary'
import { ReviewHighlights } from '@/features/marketplace/components/reviews/review-highlights'
import { StarRating } from '@/features/marketplace/components/reviews/star-rating'
import { formatRating } from '@/features/marketplace/lib/review-labels'
import { formatNumber } from '@/lib/format'
import type { PortalProductRating } from '../../api/review-types'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { QueryBoundary } from '../../components/query-boundary'
import { usePortalReviewSummary } from '../../lib/reviews'


function ProductRatings({ title, items }: { title: string; items: PortalProductRating[] }) {
  if (items.length === 0) return null
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2">
      <h3 className="text-sm font-semibold text-ap-ink">{title}</h3>
      <ul className="flex flex-col divide-y divide-ap-line border-y border-ap-line">
        {items.map((item) => (
          <li key={item.productId} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 break-words text-ap-ink">{item.name}</span>
            <span className="flex shrink-0 items-center gap-2 text-ap-muted tabular-nums">
              <StarRating value={item.average} size="sm" />
              <span className="font-semibold text-ap-ink">{formatRating(item.average)}</span>
              <span>({formatNumber(item.count)})</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Promedio, distribución (filtra la lista), categorías, insignias y productos mejor y peor calificados. */
export function SummarySection({ stars, onStars }: { stars: number | undefined; onStars: (stars: number | undefined) => void }) {
  const result = usePortalReviewSummary()
  return (
    <QueryBoundary result={result} what="el resumen de reseñas" keepPrevious skeleton={<ListSkeleton rows={2} label="Cargando el resumen de reseñas" />}>
      {(data) =>
        data.summary.count === 0 ? (
          <EmptyState
            icon={<StarIcon />}
            title="Aún no tienes reseñas"
            description="Las reseñas llegan cuando un comprador califica un pedido entregado. Despacha a tiempo y con la referencia correcta; así llegan las primeras estrellas."
          />
        ) : (
          <section aria-labelledby="resumen-resenas" className="flex flex-col gap-5">
            <h2 id="resumen-resenas" className="sr-only">
              Resumen de reseñas
            </h2>
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-12">
              <div className="flex min-w-0 flex-col gap-4">
                <RatingSummary summary={data.summary} selectedStars={stars} onSelectStars={onStars} />
                <ReviewHighlights kind="store" highlights={data.summary.highlights} />
              </div>
              <AspectBars kind="store" aspects={data.summary.aspects} className="min-w-0" />
            </div>
            {data.topProducts.length + data.bottomProducts.length > 0 ? (
              <div className="grid gap-6 md:grid-cols-2">
                <ProductRatings title="Productos mejor calificados" items={data.topProducts} />
                <ProductRatings title="Productos por mejorar" items={data.bottomProducts} />
              </div>
            ) : null}
          </section>
        )
      }
    </QueryBoundary>
  )
}
