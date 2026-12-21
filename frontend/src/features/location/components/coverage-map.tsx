import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { HelpHint } from '@/components/common/help-hint'
import { ErrorState } from '@/components/common/states'
import { Skeleton } from '@/components/ui/skeleton'
import { storeProductsPath } from '@/features/marketplace/lib/paths'
import { SponsoredLabel } from '@/features/marketplace/components/ads/sponsored-listing'
import { trackAdClick } from '@/features/marketplace/lib/ad-events'
import { pluralize } from '@/lib/format'
import { cn } from '@/lib/utils'
import { MAP_LIMIT_EXACT, MAP_LIMIT_ZONE } from '../api/types'
import { useMapArea, useMapBranches } from '../hooks'
import { formatKm } from '../lib/geo'
import { FALLBACK_LIST_MAX, ROW_PLACEHOLDERS } from './coverage-map-parts/map-elements'
import { RecommendedDot, UserDot } from './coverage-map-parts/legend-dots'
import { useMapInstance } from './coverage-map-parts/use-map-instance'
import { useMapMarkers } from './coverage-map-parts/use-map-markers'

/**
 * Mini mapa de cobertura del inicio: todas (o casi todas) las sedes del área elegida sobre un mapa monocromo de
 * MapLibre (cargado en diferido). Las sedes cercanas se agrupan; los almacenes recomendados (campaña «Mapa del
 * inicio») nunca se agrupan, salen primero y llevan la etiqueta «Patrocinado». Si el mapa falla (WebGL, estilo, red)
 * queda una lista de respaldo.
 */
export function CoverageMap() {
  const area = useMapArea()
  const result = useMapBranches()
  const branches = result.data
  const exact = area.precision === 'exact'
  const user = exact ? area.user : undefined

  const wanted = result.status !== 'error' && !!branches && branches.length > 0
  const { mapRef, libRef, areaRef, containerRef, mapReady, showMap } = useMapInstance(area, wanted)
  useMapMarkers({ mapRef, libRef, areaRef, mapReady, branches, area, user })

  const hasDistances = exact && !!branches?.some((branch) => branch.distanceKm !== undefined)
  // Si la respuesta llegó al tope, no son todas las sedes del área.
  const truncated = (branches?.filter((branch) => !branch.recommended).length ?? 0) >= (exact ? MAP_LIMIT_EXACT : MAP_LIMIT_ZONE)

  let body: ReactNode
  if (result.status === 'error') {
    body = (
      <ErrorState
        title="No pudimos cargar los almacenes cercanos"
        description="Revisa tu conexión e inténtalo de nuevo. Mientras tanto, puedes buscar lo que necesitas por nombre."
        onRetry={result.retry}
      />
    )
  } else if (!branches) {
    body = (
      <div aria-hidden className="flex flex-col gap-3">
        <Skeleton className="aspect-[4/3] min-h-60 w-full rounded-lg" />
        <div className="flex flex-col divide-y divide-ap-line">
          {ROW_PLACEHOLDERS.map((row) => (
            <div key={row} className="flex items-center justify-between gap-4 py-3">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
        </div>
      </div>
    )
  } else if (branches.length === 0) {
    body = (
      <div className="flex flex-col items-start gap-2 py-2">
        <p className="font-semibold text-ap-ink">Aún no hay almacenes en {area.label}</p>
        <p className="text-sm text-ap-muted">Elige otra zona en la cabecera o mira el directorio completo.</p>
      </div>
    )
  } else {
    const hasRecommended = branches.some((branch) => branch.recommended)
    const listed = branches.slice(0, FALLBACK_LIST_MAX)
    body = (
      <>
        {showMap ? (
          <div
            ref={containerRef}
            role="region"
            aria-label="Mapa de almacenes"
            className="aspect-[4/3] min-h-60 w-full overflow-hidden rounded-lg border border-ap-line bg-ap-paper"
          />
        ) : null}
        {showMap ? (
          <p className="text-sm text-ap-muted tabular-nums">
            {truncated
              ? `Mostrando ${pluralize(branches.length, 'almacén', 'almacenes')} de ${area.label}`
              : `${pluralize(branches.length, 'almacén', 'almacenes')} en ${exact ? 'el mapa' : area.label}`}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-ap-line border-y border-ap-line">
            {listed.map((branch) => (
              <li key={branch.key} className="group relative flex items-start justify-between gap-4 py-3">
                <div className="flex min-w-0 flex-col gap-1">
                  {branch.recommended ? <SponsoredLabel /> : null}
                  <Link
                    onClick={() => {
                      if (branch.adImpressionToken) trackAdClick(branch.adImpressionToken)
                    }}
                    to={storeProductsPath(branch.storeId)}
                    data-stretched-link
                    className="font-semibold text-ap-ink after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--focus)] group-hover:text-ap-red"
                  >
                    {branch.storeName}
                  </Link>
                  <p className="text-sm text-ap-muted">
                    {branch.area ?? branch.branchName}
                    {branch.city ? `, ${branch.city}` : ''}
                  </p>
                </div>
                {branch.distanceKm !== undefined ? (
                  <span className="ap-ref shrink-0 pt-0.5 text-ap-ink">
                    {formatKm(branch.distanceKm)}
                    <span className="sr-only"> en línea recta</span>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {!showMap && branches.length > listed.length ? (
          <p className="text-sm text-ap-muted tabular-nums">
            y {pluralize(branches.length - listed.length, 'almacén más', 'almacenes más')} en el directorio
          </p>
        ) : null}
        <div className="flex flex-col gap-1 text-xs text-ap-muted">
          {showMap && hasRecommended ? (
            <p className="flex items-center gap-2">
              <RecommendedDot />
              Recomendado (patrocinado)
            </p>
          ) : null}
          {exact && user ? (
            <p className="flex items-center gap-2">
              <UserDot />
              Tu ubicación aproximada
            </p>
          ) : null}
        </div>
      </>
    )
  }

  return (
    <section
      aria-labelledby="cerca-titulo"
      aria-busy={result.isStale || undefined}
      className={cn(
        'flex min-w-0 flex-col gap-4 self-start rounded-xl border border-ap-line bg-ap-white p-5 transition-opacity duration-150 sm:p-6',
        result.isStale && branches && 'opacity-60',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="cerca-titulo" className="text-block-title text-ap-ink">
          {exact
            ? 'Almacenes cerca de ti'
            : area.label === 'Colombia'
              ? 'Almacenes en Colombia'
              : `Almacenes cerca de ${area.label}`}
        </h2>
        {showMap ? (
          <HelpHint label="Ayuda: cómo usar el mapa">
            <p>Toca un punto para ver el almacén. Si hay varios juntos, tócalos para acercar.</p>
            {exact && hasDistances ? <p className="mt-1">Las distancias son en línea recta desde tu ubicación.</p> : null}
            {!exact && truncated ? <p className="mt-1">Es una muestra de almacenes de {area.label}; cambia en cada visita.</p> : null}
            <p className="mt-1">Con el cursor, usa Ctrl + rueda para acercar.</p>
          </HelpHint>
        ) : null}
      </div>
      {body}
      <Link
        to="/tiendas"
        className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline"
      >
        Ver el directorio de tiendas
      </Link>
    </section>
  )
}
