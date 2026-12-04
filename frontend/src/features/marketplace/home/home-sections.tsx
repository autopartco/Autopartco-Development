import { Link } from 'react-router'
import { CheckIcon, ChevronRightIcon } from 'lucide-react'
import { Container } from '@/components/common/page-header'
import { Reveal } from '@/components/common/reveal'
import { SectionHeader } from '@/components/common/section-header'
import { EmptyState, ErrorState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { MarketplaceError, type HomeData } from '../api/types'
import { pluralize } from '@/lib/format'
import type { AsyncResult } from '@/lib/use-async'
import { categoryPath } from '../lib/paths'
import { humanizeCode } from '../lib/humanize-code'
import { categoryIcon } from './category-icons'

/** Bloques de la portada bajo el hero: categorías y vendedores (los destacados están en `featured-tabs.tsx`). */

type Home = AsyncResult<HomeData>

/** Mensaje de error del inicio según el código del servidor. */
function homeErrorCopy(error: unknown): { title: string; description?: string } {
  const code = error instanceof MarketplaceError ? error.code : undefined
  if (code === 'HOME_RATE_LIMITED' || (error instanceof MarketplaceError && error.status === 429)) {
    return { title: 'Vas muy rápido', description: 'Espera unos segundos y prueba otra vez.' }
  }
  if (code === 'HOME_POINT_OUTSIDE_COVERAGE' || code === 'HOME_POINT_INCOMPLETE' || code === 'HOME_CITY_INVALID') {
    return {
      title: 'Aún no llegamos a esa zona',
      description: 'Elige otra ciudad arriba o busca lo que necesitas por nombre.',
    }
  }
  return { title: 'No pudimos cargar esta sección. Intenta de nuevo' }
}

export function HomeError({ home }: { home: Home }) {
  return <ErrorState {...homeErrorCopy(home.error)} onRetry={home.retry} />
}

/* ------------------------------------------------------------------ */
/* 2. Categorías (acceso rápido)                                       */
/* ------------------------------------------------------------------ */

function CategoriesIndex({ home }: { home: Home }) {
  const categories = home.data?.categories
  if (home.status === 'error') return <HomeError home={home} />
  if (!categories) {
    return (
      <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4" aria-hidden>
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index} className="border-t border-ap-line py-4">
            <Skeleton className="h-5 w-2/3" />
          </li>
        ))}
      </ul>
    )
  }
  if (categories.length === 0) {
    return (
      <EmptyState
        title="Muy pronto verás las categorías aquí"
        description="Mientras tanto, escribe lo que necesitas en el buscador."
      />
    )
  }
  return (
    <ul className="grid gap-x-8 border-b border-ap-line sm:grid-cols-2 lg:grid-cols-4">
      {categories.map((category) => {
        const Icon = categoryIcon(category.code)
        return (
          <Reveal as="li" key={category.id} className="border-t border-ap-line">
            <Link
              to={categoryPath(category.code.toLowerCase())}
              className="group flex min-h-14 items-center gap-3 py-3 transition-colors hover:text-ap-red"
            >
              <Icon className="size-5 shrink-0 text-ap-steel group-hover:text-ap-red" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ap-ink underline-offset-4 group-hover:text-ap-red group-hover:underline">{humanizeCode(category.code)}</span>
                <span className="text-sm text-ap-muted tabular-nums">{pluralize(category.productCount, 'repuesto', 'repuestos')}</span>
              </span>
              <ChevronRightIcon className="ap-nudge size-4 shrink-0 text-ap-steel group-hover:text-ap-red" aria-hidden />
            </Link>
          </Reveal>
        )
      })}
    </ul>
  )
}

export function QuickAccessSection({ home }: { home: Home }) {
  const total = home.data?.categories.length
  return (
    <section aria-label="Categorías" className="py-10 lg:py-16">
      <Container>
        <SectionHeader
          index={total ? pluralize(total, 'sistema', 'sistemas') : undefined}
          title="Busca por categoría"
          action={{ to: '/categorias', label: 'Ver todas' }}
        />
        <CategoriesIndex home={home} />
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 4. Para vendedores                                                  */
/* ------------------------------------------------------------------ */

const SELLER_BENEFITS = ['Más clientes en tu ciudad', 'Empieza gratis', 'Pedidos y citas en un lugar'] as const

/** Franja para vendedores: una frase, tres ítems cortos y un solo CTA. */
export function SellersSection() {
  return (
    <section aria-label="Para vendedores" className="border-t border-ap-line bg-ap-paper py-10 lg:py-16">
      <Container className="grid items-center gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
        <Reveal className="flex flex-col gap-6">
          <SectionHeader
            title="Vende a quienes ya te buscan"
            description="Para almacenes y talleres de Colombia."
            className="mb-0 sm:mb-0"
          />
          <div>
            <Button size="lg" nativeButton={false} render={<Link to="/vender" />}>
              Registrar mi almacén
            </Button>
          </div>
        </Reveal>
        <ul className="flex flex-col">
          {SELLER_BENEFITS.map((benefit) => (
            <li key={benefit} className="flex items-center gap-3 border-t border-ap-graphite py-4 text-ap-ink">
              <CheckIcon className="size-4 shrink-0 text-ap-red" aria-hidden />
              {benefit}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  )
}
