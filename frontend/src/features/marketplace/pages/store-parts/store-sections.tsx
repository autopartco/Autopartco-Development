import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Container } from '@/components/common/page-header'
import { SectionHeader } from '@/components/common/section-header'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSession } from '@/features/auth/hooks'
import { ReviewDialog } from '@/features/reviews/components/review-dialog'
import { ServiceCard, ServiceGrid } from '@/features/services/components/service-card'
import { storeServiceToSummary } from '@/features/services/lib/format'
import type { StoreBranch, StoreProfile } from '../../api/types'
import { ReviewsSection } from '../../components/reviews/reviews-section'
import { useReviewEligibility } from '../../hooks'

/** Invitación a calificar al almacén: abre el diálogo de reseña con los pedidos entregados sin calificar. */
function RateStoreAction({ store, orderIds }: { store: StoreProfile; orderIds: string[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col items-start gap-2 rounded-xl border border-ap-line-strong bg-ap-white p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-ap-ink">Recibiste un pedido de esta tienda. Cuéntanos cómo te fue; tu opinión ayuda a otros compradores.</p>
      <Button className="shrink-0" onClick={() => setOpen(true)}>
        Califica a {store.name}
      </Button>
      {open ? (
        <ReviewDialog
          open
          onOpenChange={setOpen}
          target={{ type: 'store', id: store.id }}
          targetName={store.name}
          orders={orderIds.map((id) => ({ id, label: `Pedido ${id.slice(0, 8).toUpperCase()}` }))}
        />
      ) : null}
    </div>
  )
}

/**
 * «Lo que dicen sus clientes»: resumen, categorías, insignias y lista, más la invitación a calificar para quien
 * recibió un pedido del almacén.
 */
export function StoreReviews({ store }: { store: StoreProfile }) {
  const session = useSession()
  const location = useLocation()
  const eligibility = useReviewEligibility(store.id, session?.user.email)
  const eligibleOrders = eligibility.data?.eligibleOrderIds ?? []

  return (
    <ReviewsSection
      target={{ type: 'store', id: store.id }}
      id="resenas"
      index="Tienda / Opiniones"
      title="Lo que dicen sus clientes"
      storeName={store.name}
      emptyText="Las opiniones las publican compradores que ya recibieron un pedido de esta tienda, para que otros compren con confianza."
      emptyExtra={
        !session ? (
          <p className="text-sm text-ap-muted">
            ¿Ya le compraste?{' '}
            <Link to="/ingresar" state={{ from: location }} className="font-semibold text-ap-red underline-offset-4 hover:underline">
              Ingresa para calificarla
            </Link>
          </p>
        ) : null
      }
      action={eligibleOrders.length > 0 ? <RateStoreAction store={store} orderIds={eligibleOrders} /> : null}
    />
  )
}

export function AboutSection({ store }: { store: StoreProfile }) {
  if (!store.description) return null
  return (
    <section className="flex flex-col gap-3">
      <SectionHeader title="Sobre la tienda" className="mb-0 sm:mb-0" />
      <p className="max-w-prose whitespace-pre-line text-ap-ink">{store.description}</p>
    </section>
  )
}

export function ServicesSection({ store, branches, wide }: { store: StoreProfile; branches: StoreBranch[]; wide: boolean }) {
  if (store.services.length === 0) return null
  return (
    <section id="servicios" className="flex scroll-mt-24 flex-col gap-4">
      <SectionHeader title="Servicios que ofrece" description="Precios de referencia; confirma el valor con la tienda." className="mb-0 sm:mb-0" />
      <ServiceGrid className={wide ? 'lg:grid-cols-3' : undefined}>
        {store.services.map((service) => (
          <li key={service.id}>
            <ServiceCard service={storeServiceToSummary(service, store, branches)} />
          </li>
        ))}
      </ServiceGrid>
    </section>
  )
}

export function BranchesSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="aspect-[4/3] w-full rounded-lg" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

export function StoreSkeleton() {
  return (
    <>
      <span className="sr-only" role="status">
        Cargando tienda
      </span>
      <div aria-hidden>
        <Container className="py-6">
          <Skeleton className="h-4 w-56" />
        </Container>
        <Skeleton className="h-36 w-full rounded-none sm:h-48 lg:h-60" />
        <Container>
          <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
            <Skeleton className="-mt-12 size-24 rounded-xl sm:-mt-16 sm:size-32" />
            <div className="flex flex-1 flex-col gap-2 sm:pt-3">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-1/4" />
            </div>
          </div>
          <Skeleton className="mt-5 h-11 w-64" />
          <Skeleton className="mt-6 h-20 w-full" />
        </Container>
      </div>
    </>
  )
}
