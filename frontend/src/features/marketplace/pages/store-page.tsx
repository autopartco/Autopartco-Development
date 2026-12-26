import { useEffect } from 'react'
import { useParams } from 'react-router'
import { Breadcrumbs, Container } from '@/components/common/page-header'
import { ErrorState } from '@/components/common/states'
import { cn } from '@/lib/utils'
import { trackView } from '@/lib/visibility'
import { isNotFoundError, type StoreProfile } from '../api/types'
import { BranchesPanel } from '../components/store/branches-panel'
import { StoreFacts } from '../components/store/store-facts'
import { StoreHeader } from '../components/store/store-header'
import { useStoreBranches, useStoreProfile } from '../hooks'
import { storePath } from '../lib/paths'
import { NotFoundContent } from './not-found-page'
import { StoreProducts } from './store-parts/store-products'
import { AboutSection, BranchesSkeleton, ServicesSection, StoreReviews, StoreSkeleton } from './store-parts/store-sections'

function StoreDetail({ store }: { store: StoreProfile }) {
  useEffect(() => {
    trackView('PROFILE_VIEW', store.id)
  }, [store.id])

  const branchesResult = useStoreBranches(store.id)
  const branches = branchesResult.data ?? []
  const loadingBranches = !branchesResult.data && branchesResult.status !== 'error' && store.branchCount > 0
  const hasBranches = branches.length > 0
  const hasLeft = !!store.description || store.services.length > 0
  const hasRight = hasBranches || loadingBranches
  // Una sola columna con contenido: ocupa todo el ancho; con las dos, el mapa queda fijo a la derecha.
  const twoColumns = hasLeft && hasRight

  return (
    <>
      <title>{`${store.name} | Tiendas Autopartco`}</title>
      <StoreHeader
        store={store}
        branches={branches}
        crumbs={<Breadcrumbs items={[{ label: 'Inicio', to: '/' }, { label: 'Tiendas', to: '/tiendas' }, { label: store.name }]} />}
      />
      <Container className="flex flex-col gap-10 pt-6 pb-8 sm:gap-12 sm:pb-12">
        <StoreFacts store={store} branches={branches} />

        {hasLeft || hasRight ? (
          <div className={cn('grid gap-10', twoColumns && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-12')}>
            {hasLeft ? (
              <div className="flex min-w-0 flex-col gap-10">
                {/* Un taller (solo servicios) abre en sus servicios; con repuestos, primero «Sobre la tienda». */}
                {store.businessType === 'SERVICES' ? (
                  <>
                    <ServicesSection store={store} branches={branches} wide={!twoColumns} />
                    <AboutSection store={store} />
                  </>
                ) : (
                  <>
                    <AboutSection store={store} />
                    <ServicesSection store={store} branches={branches} wide={!twoColumns} />
                  </>
                )}
              </div>
            ) : null}
            {hasBranches ? (
              <BranchesPanel
                storeId={store.id}
                storeName={store.name}
                storePath={storePath(store.id)}
                branches={branches}
                whatsappMessage={store.whatsappMessage}
                whatsappEnabled={store.whatsappEnabled}
                wide={!twoColumns}
              />
            ) : loadingBranches ? (
              <BranchesSkeleton />
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-12 border-t border-ap-graphite pt-8 sm:gap-16">
          <StoreProducts store={store} branches={branches} />
          <StoreReviews store={store} />
        </div>
      </Container>
    </>
  )
}

/**
 * Perfil público del almacén `/tiendas/:storeId`: portada con acciones, datos destacados, «Sobre la tienda» y servicios
 * junto al mapa de sedes, repuestos (con filtro por sede) y reseñas. Una sección sin datos no se dibuja.
 */
export default function StorePage() {
  const { storeId = '' } = useParams()
  const profile = useStoreProfile(storeId)

  if (profile.status === 'error') {
    if (isNotFoundError(profile.error)) {
      return (
        <NotFoundContent
          title="No encontramos esta tienda"
          description="Puede que ya no publique en Autopartco o que el enlace esté incompleto. Revisa el directorio de tiendas."
        />
      )
    }
    return (
      <Container className="py-10">
        <ErrorState title="No pudimos cargar esta tienda" onRetry={profile.retry} />
      </Container>
    )
  }
  // Al recargar tras publicar una reseña se mantiene la página; el esqueleto solo al cambiar de tienda.
  if (!profile.data || (profile.isStale && profile.data.id !== storeId)) return <StoreSkeleton />
  return <StoreDetail key={profile.data.id} store={profile.data} />
}
