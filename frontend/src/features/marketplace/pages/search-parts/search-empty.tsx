import { Link } from 'react-router'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { CoverageNotice } from '@/features/location/components/coverage-notice'
import { useCoverage, useMapArea } from '@/features/location/hooks'
import { pluralize } from '@/lib/format'
import type { FilterOptions, SearchResult } from '../../api/types'
import { categoryPath } from '../../lib/paths'
import type { SearchState } from '../../lib/search-query'

export function EmptyResults({
  state,
  options,
  activeCount,
  onClear,
}: {
  state: SearchState
  options: FilterOptions | undefined
  activeCount: number
  onClear: () => void
}) {
  return (
    <EmptyState
      title={state.q ? `No encontramos repuestos para “${state.q}”` : 'Ningún repuesto coincide con estos filtros'}
      description={
        <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">
          {state.q ? <li>Revisa la ortografía o usa menos palabras, por ejemplo “pastillas”.</li> : null}
          <li>Busca por la referencia o número de parte que aparece en la pieza.</li>
          {activeCount > 0 ? <li>Quita algunos filtros o amplía el radio para ver más resultados.</li> : null}
        </ul>
      }
    >
      <div className="flex flex-col gap-4">
        {activeCount > 0 ? (
          <Button variant="outline" className="w-fit px-4" onClick={onClear}>
            Quitar todos los filtros
          </Button>
        ) : null}
        {options && options.categories.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-ap-ink">O explora por categoría</p>
            <ul className="flex flex-wrap gap-2">
              {options.categories.slice(0, 8).map((category) => (
                <li key={category.id}>
                  <Link
                    to={categoryPath(category.slug)}
                    className="inline-flex h-10 items-center rounded-sm border border-ap-line-strong bg-ap-white px-3 text-sm text-ap-ink transition-colors hover:border-ap-graphite hover:bg-ap-paper pointer-coarse:h-11"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </EmptyState>
  )
}

/**
 * Vacío con «Cerca de mí» activo: si la ubicación no tiene almacenes cerca, lo dice y ofrece buscar en todo el país
 * (quita la cercanía y el radio); con cobertura, o mientras se sabe, el vacío normal.
 */
export function NearbyEmptyResults({ onClearRadius, ...empty }: Parameters<typeof EmptyResults>[0] & { onClearRadius: () => void }) {
  const area = useMapArea()
  const { status } = useCoverage(area)
  if (status === 'uncovered') return <CoverageNotice variant="empty" area={area} onClearRadius={onClearRadius} />
  return <EmptyResults {...empty} />
}

export function ResultCount({ page, loading }: { page: SearchResult | undefined; loading: boolean }) {
  return (
    <p role="status" aria-live="polite" className="text-sm text-ap-muted tabular-nums">
      {page && !loading ? (
        <>
          <strong className="font-semibold text-ap-ink">{pluralize(page.total, 'resultado', 'resultados')}</strong>
          {page.totalPages > 1 ? ` · página ${page.page} de ${page.totalPages}` : ''}
        </>
      ) : (
        'Buscando repuestos…'
      )}
    </p>
  )
}
