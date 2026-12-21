import { useId, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { SectionHeader } from '@/components/common/section-header'
import { EmptyState, ErrorState } from '@/components/common/states'
import { OptionSelect } from '@/components/common/option-select'
import { Button } from '@/components/ui/button'
import { useStoreDistances } from '@/features/location/hooks'
import { pluralize } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { StoreBranch, StoreProfile } from '../../api/types'
import { ProductCard, ProductGrid, ProductGridSkeleton } from '../../components/product-card'
import { ResultsPagination } from '../../components/results-pagination'
import { useProductSearch } from '../../hooks'
import { storeProductsPath } from '../../lib/paths'
import { PAGE_SIZE, parseProductQuery, QUERY_PARAMS } from '../../lib/product-query'

/** Hasta 6 sedes se filtran con botones; con más, un selector (no desborda en 360 px). */
const MAX_BRANCH_CHIPS = 6

function BranchFilter({ branches, value, onChange }: { branches: StoreBranch[]; value: string | undefined; onChange: (branchId: string | undefined) => void }) {
  const selectId = useId()
  if (branches.length > MAX_BRANCH_CHIPS) {
    return (
      <OptionSelect
        id={selectId}
        label="Ver repuestos de la sede"
        emptyLabel="Todas las sedes"
        value={value ?? ''}
        options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
        onValueChange={(branchId) => onChange(branchId || undefined)}
        className="max-w-sm"
      />
    )
  }
  const chip = (selected: boolean) =>
    cn(
      'inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-medium transition-colors',
      selected ? 'border-ap-graphite bg-ap-graphite text-ap-white' : 'border-input bg-ap-white text-ap-ink hover:border-ap-graphite hover:bg-ap-paper',
    )
  return (
    <div role="group" aria-label="Filtrar repuestos por sede" className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={!value} className={chip(!value)} onClick={() => onChange(undefined)}>
        Todas las sedes
      </button>
      {branches.map((branch) => (
        <button key={branch.id} type="button" aria-pressed={value === branch.id} className={chip(value === branch.id)} onClick={() => onChange(branch.id)}>
          {branch.name}
        </button>
      ))}
    </div>
  )
}

export function StoreProducts({ store, branches }: { store: StoreProfile; branches: StoreBranch[] }) {
  // Un taller que solo presta servicios no muestra una sección de repuestos vacía.
  const servicesOnly = store.businessType === 'SERVICES'
  const [searchParams, setSearchParams] = useSearchParams()
  const parsed = parseProductQuery(searchParams)
  const page = parsed.page
  // Un `?sucursal=` que no es de esta tienda se ignora (el servidor respondería 400).
  const branchId = branches.some((branch) => branch.id === parsed.branch) ? parsed.branch : undefined
  const query = { ...parseProductQuery(new URLSearchParams()), store: store.id, branch: branchId, page, pageSize: PAGE_SIZE }
  const results = useProductSearch(query)
  const distances = useStoreDistances()

  function selectBranch(next: string | undefined) {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        params.delete(QUERY_PARAMS.page)
        if (next) params.set(QUERY_PARAMS.branch, next)
        else params.delete(QUERY_PARAMS.branch)
        return params
      },
      { replace: true, preventScrollReset: true },
    )
  }

  if (servicesOnly && results.data && results.data.total === 0 && !branchId) return null

  let content: ReactNode
  if (results.status === 'error') {
    content = <ErrorState title="No pudimos cargar los repuestos de esta tienda" onRetry={results.retry} />
  } else if (!results.data) {
    content = (
      <>
        <span className="sr-only" role="status">
          Cargando repuestos
        </span>
        <ProductGridSkeleton count={6} className="lg:grid-cols-4" />
      </>
    )
  } else if (results.data.items.length === 0) {
    content = branchId ? (
      <EmptyState
        title="Esta sede no tiene repuestos publicados"
        description="Prueba con otra sede o mira todo el catálogo de la tienda."
      >
        <Button variant="outline" onClick={() => selectBranch(undefined)}>
          Ver todas las sedes
        </Button>
      </EmptyState>
    ) : (
      <EmptyState
        title="Esta tienda aún no tiene repuestos disponibles"
        description="Cuando publique repuestos con existencias aparecerán aquí. Mientras tanto, busca la pieza en otras tiendas."
      >
        <Link to="/buscar" className="inline-flex min-h-11 items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline">
          Buscar en todas las tiendas
        </Link>
      </EmptyState>
    )
  } else {
    content = (
      <>
        <ProductGrid className="lg:grid-cols-4" busy={results.isStale}>
          {results.data.items.map((product) => (
            <ProductCard key={product.listingKey} product={product} distanceKm={product.store ? distances.get(product.store.id) : undefined} />
          ))}
        </ProductGrid>
        <ResultsPagination page={results.data.page} totalPages={results.data.totalPages} />
      </>
    )
  }

  return (
    <section className="flex scroll-mt-24 flex-col gap-5">
      <SectionHeader
        title="Repuestos publicados"
        index={results.data ? pluralize(results.data.total, 'repuesto disponible', 'repuestos disponibles') : undefined}
        action={{ label: 'Buscar con filtros', to: storeProductsPath(store.id) }}
        className="mb-0 sm:mb-0"
      />
      {branches.length > 1 ? <BranchFilter branches={branches} value={branchId} onChange={selectBranch} /> : null}
      {content}
    </section>
  )
}
