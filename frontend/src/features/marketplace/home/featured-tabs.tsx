import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { Container } from '@/components/common/page-header'
import { SectionHeader } from '@/components/common/section-header'
import { EmptyState } from '@/components/common/states'
import { TabIndicator } from '@/components/common/tab-indicator'
import { ServiceCard, ServiceCardSkeleton } from '@/features/services/components/service-card'
import type { AsyncResult } from '@/lib/use-async'
import { cn } from '@/lib/utils'
import type { HomeData } from '../api/types'
import { SponsoredListing } from '../components/ads/sponsored-listing'
import { ProductCard, ProductGrid, ProductGridSkeleton } from '../components/product-card'
import { HomeError } from './home-sections'

type Home = AsyncResult<HomeData>
type TabId = 'parts' | 'services' | 'promos'

/** Tarjetas por pestaña: una sola fila en escritorio. */
const PER_TAB = 4

const LINK_CLASS = 'inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline'

/**
 * Destacados: un solo bloque con pestañas Repuestos / Servicios / Promociones (esta última solo si hay promociones
 * vigentes). Pestañas con patrón ARIA: flechas, Inicio y Fin mueven el foco y la selección.
 */
export function FeaturedTabsSection({ home }: { home: Home }) {
  const uid = useId()
  const [selected, setSelected] = useState<TabId>('parts')
  const refs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({})
  const services = home.data?.services
  const promoted = services?.promoted ?? []
  const servicesAvailable = !home.data || !!services

  const tabs: { id: TabId; label: string; link: { to: string; label: string } }[] = [
    { id: 'parts', label: 'Repuestos', link: { to: '/buscar', label: 'Ver el catálogo' } },
    ...(servicesAvailable
      ? [{ id: 'services' as const, label: 'Servicios', link: { to: '/servicios', label: 'Ver todos los servicios' } }]
      : []),
    ...(promoted.length > 0
      ? [{ id: 'promos' as const, label: 'Promociones', link: { to: '/servicios?oferta=1', label: 'Ver promociones' } }]
      : []),
  ]
  const active = tabs.find((tab) => tab.id === selected) ?? tabs[0]

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const last = tabs.length - 1
    const next =
      event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : undefined
    if (next === undefined) return
    event.preventDefault()
    setSelected(tabs[next].id)
    refs.current[tabs[next].id]?.focus()
  }

  return (
    <section aria-label="Destacados" className="border-t border-ap-line py-10 lg:py-16">
      <Container>
        <SectionHeader title="Destacados" description="Repuestos y servicios para empezar." className="mb-4 sm:mb-4" />
        <div className="mb-6 flex items-center justify-between gap-4 border-b border-ap-line">
          <div role="tablist" aria-label="Tipo de destacado" className="relative -mb-px flex gap-1 overflow-x-auto">
            <TabIndicator group="home-featured" />
            {tabs.map((tab, index) => {
              const isActive = tab.id === active.id
              return (
                <button
                  key={tab.id}
                  ref={(node) => {
                    refs.current[tab.id] = node
                  }}
                  type="button"
                  role="tab"
                  id={`${uid}-tab-${tab.id}`}
                  aria-selected={isActive}
                  aria-controls={`${uid}-panel`}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => setSelected(tab.id)}
                  onKeyDown={(event) => onKeyDown(event, index)}
                  className={cn(
                    'inline-flex min-h-11 items-center border-b-2 border-transparent px-4 text-sm font-semibold whitespace-nowrap ap-transition-colors',
                    isActive ? 'text-ap-ink' : 'text-ap-muted hover:border-ap-line-strong hover:text-ap-ink',
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
          {home.status === 'error' ? null : (
            <Link to={active.link.to} className={LINK_CLASS}>
              {active.link.label}
            </Link>
          )}
        </div>
        <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${active.id}`}>
          {home.status === 'error' ? <HomeError home={home} /> : <Panel tab={active.id} home={home} />}
        </div>
      </Container>
    </section>
  )
}

function ServiceGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden>
      {Array.from({ length: PER_TAB }, (_, index) => (
        <ServiceCardSkeleton key={index} />
      ))}
    </div>
  )
}

function Panel({ tab, home }: { tab: TabId; home: Home }) {
  if (tab === 'parts') {
    const featured = home.data?.featured
    if (!featured) return <ProductGridSkeleton count={PER_TAB} className="lg:grid-cols-4" />
    if (featured.length === 0) {
      return (
        <EmptyState title="Pronto verás repuestos destacados" description="Mientras tanto, conoce las tiendas.">
          <Link to="/tiendas" className={LINK_CLASS}>
            Ver tiendas
          </Link>
        </EmptyState>
      )
    }
    return (
      <ProductGrid className="lg:grid-cols-4">
        {featured.slice(0, PER_TAB).map((product, index) =>
          product.sponsored ? (
            <SponsoredListing key={`${product.listingKey}:${index}`} product={product} variant="card" />
          ) : (
            <ProductCard key={`${product.listingKey}:${index}`} product={product} distanceKm={product.distanceKm} />
          ),
        )}
      </ProductGrid>
    )
  }
  const services = home.data?.services
  if (!services) return <ServiceGridSkeleton />
  const list = tab === 'promos' ? services.promoted : services.nearby
  if (list.length === 0) {
    return (
      <EmptyState title="Todavía no hay servicios cerca de ti" description="Elige tu ciudad arriba o explora todos.">
        <Link to="/servicios" className={LINK_CLASS}>
          Ver todos los servicios
        </Link>
      </EmptyState>
    )
  }
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {list.slice(0, PER_TAB).map((service) => (
        <li key={service.id}>
          <ServiceCard service={service} />
        </li>
      ))}
    </ul>
  )
}
