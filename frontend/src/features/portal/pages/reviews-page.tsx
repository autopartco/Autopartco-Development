import { useId } from 'react'
import { useSearchParams } from 'react-router'
import { SearchXIcon } from 'lucide-react'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { pluralize } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'
import { getReviewPortalService } from '../api/review-service'
import type { PortalReviewType } from '../api/review-types'
import { FilterBar } from '../components/filter-bar'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { PageHeader } from '@/components/common/workspace-header'
import { QueryBoundary } from '../components/query-boundary'
import { ServerPager } from '@/components/common/server-pager'
import { StatusBadge } from '@/components/common/status-badge'
import { usePortal } from '../context'
import { usePortalReviewSummary } from '../lib/reviews'

import { ReviewItem } from './reviews/review-item'
import { SummarySection } from './reviews/summary-section'
import { TYPE_FILTERS, TYPE_PARAM } from './reviews/model'

/**
 * `/portal/:storeId/resenas`: reseñas del almacén y de sus productos. Los filtros viven en la URL; con
 * `REVIEW_REPLY` se responde en línea y sin él la pantalla es de solo lectura.
 */
export default function PortalReviewsPage() {
  const { storeId, can } = usePortal()
  const canReply = can('REVIEW_REPLY')
  const [params, setParams] = useSearchParams()
  const starsId = useId()
  const typeId = useId()

  const type: '' | PortalReviewType = params.get('tipo') === 'almacen' ? 'store' : params.get('tipo') === 'productos' ? 'product' : ''
  const unanswered = params.get('respuesta') === 'sin-responder'
  const starsParam = Number(params.get('estrellas'))
  const stars = Number.isInteger(starsParam) && starsParam >= 1 && starsParam <= 5 ? starsParam : undefined
  const page = Math.max(1, Number(params.get('pagina')) || 1)

  const summary = usePortalReviewSummary()
  const list = useAsync(`portal:${storeId}:reviews:list:${type}:${unanswered}:${stars ?? ''}:${page}`, async () =>
    (await getReviewPortalService()).list(storeId, { type: type || undefined, replied: unanswered ? false : undefined, stars, page }),
  )

  function update(next: Record<string, string>, resetPage = true) {
    const merged = new URLSearchParams(params)
    for (const [name, value] of Object.entries(next)) {
      if (value) merged.set(name, value)
      else merged.delete(name)
    }
    if (resetPage) merged.delete('pagina')
    setParams(merged, { replace: true })
  }

  const filtered = type !== '' || unanswered || stars !== undefined
  const pendingReplies = summary.data?.unanswered ?? 0

  return (
    <>
      <title>Reseñas | Autopartco</title>
      <PageHeader
        title="Reseñas"
        help={canReply ? undefined : 'Tu rol puede ver las reseñas, pero no responderlas.'}
        meta={
          pendingReplies > 0 ? (
            <StatusBadge tone="warning">
              {pluralize(pendingReplies, 'reseña sin responder', 'reseñas sin responder')}
            </StatusBadge>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-8">
        <SummarySection stars={stars} onStars={(next) => update({ estrellas: next ? String(next) : '' })} />

        <section aria-labelledby="lista-resenas" className="flex flex-col gap-4">
          <h2 id="lista-resenas" className="text-block-title text-ap-ink">
            Todas las reseñas
          </h2>

          <FilterBar
            label="Filtrar reseñas"
            quick={{
              label: 'Filtrar por respuesta',
              value: unanswered ? 'sin-responder' : '',
              onChange: (value) => update({ respuesta: value }),
              options: [
                { value: '', label: 'Todas' },
                { value: 'sin-responder', label: 'Sin responder', count: summary.data ? pendingReplies : undefined },
              ],
            }}
            more={[
              {
                id: typeId,
                label: 'Tipo de reseña',
                placeholder: 'Todas',
                value: TYPE_PARAM[type],
                onChange: (value) => update({ tipo: value }),
                options: TYPE_FILTERS.filter((option) => option.value !== '').map((option) => ({ value: TYPE_PARAM[option.value], label: option.label })),
              },
              {
                id: starsId,
                label: 'Calificación',
                placeholder: 'Todas las estrellas',
                value: stars ? String(stars) : '',
                onChange: (value) => update({ estrellas: value }),
                options: [5, 4, 3, 2, 1].map((value) => ({ value: String(value), label: `${value} ${value === 1 ? 'estrella' : 'estrellas'}` })),
              },
            ]}
            onClearAll={() => setParams(new URLSearchParams(), { replace: true })}
          />

          <QueryBoundary result={list} what="las reseñas" keepPrevious skeleton={<ListSkeleton rows={4} label="Cargando las reseñas" />}>
            {(data) =>
              data.total === 0 ? (
                filtered ? (
                  <EmptyState icon={<SearchXIcon />} title="Ninguna reseña coincide" description="Prueba con otro tipo o calificación, o quita los filtros para ver todas.">
                    <Button variant="outline" className="h-11 px-4" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                      Quitar filtros
                    </Button>
                  </EmptyState>
                ) : (
                  <p className={cn('rounded-lg border border-ap-line px-4 py-5 text-sm text-ap-muted')}>Todavía no hay reseñas para mostrar.</p>
                )
              ) : (
                <div className="flex flex-col gap-4">
                  <ul className={cn('flex flex-col divide-y divide-ap-line border-y border-ap-line', list.isStale && 'opacity-60')} aria-busy={list.isStale || undefined}>
                    {data.items.map((review) => (
                      <ReviewItem key={`${review.type}:${review.id}`} review={review} canReply={canReply} repliedFilter={unanswered} />
                    ))}
                  </ul>
                  <ServerPager
                    page={data.page}
                    totalPages={data.totalPages}
                    total={data.total}
                    singular="reseña"
                    plural="reseñas"
                    busy={list.status === 'loading'}
                    onPageChange={(next) => update({ pagina: String(next) }, false)}
                  />
                </div>
              )
            }
          </QueryBoundary>
        </section>
      </div>
    </>
  )
}
