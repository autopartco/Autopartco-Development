import { useEffect } from 'react'
import { useParams } from 'react-router'
import { Breadcrumbs, Container, type Crumb } from '@/components/common/page-header'
import { SectionHeader } from '@/components/common/section-header'
import { ErrorState } from '@/components/common/states'
import { Skeleton } from '@/components/ui/skeleton'
import { ProductQuestions } from '@/features/questions/components/product-questions'
import { useStoreDistances } from '@/features/location/hooks'
import { trackView } from '@/lib/visibility'
import { isNotFoundError, type Product } from '../api/types'
import { FrequentlyBought } from '../components/frequently-bought'
import { ProductCard, ProductGrid } from '../components/product-card'
import { SponsoredListing } from '../components/ads/sponsored-listing'
import { ReviewsSection } from '../components/reviews/reviews-section'
import { useAds, useProduct, useRelatedProducts } from '../hooks'
import { ShareButton } from '../components/share-button'
import { categoryPath, productPath } from '../lib/paths'
import { NotFoundContent } from './not-found-page'
import { CopyReference, Gallery } from './product-parts/product-gallery'
import { ProductFacts, PurchasePanel } from './product-parts/product-facts'
import {
  AnsweredQuestionsLink,
  CompatibilityTable,
  ProductRatingLine,
  RateProductAction,
  Specifications,
} from './product-parts/product-sections'

function ProductDetail({ product }: { product: Product }) {
  const related = useRelatedProducts(product)
  // Hasta 4 anuncios PRODUCT_RELATED; sin anuncios no se muestra nada.
  const ads = useAds({ placement: 'PRODUCT_RELATED', productId: product.id }).data?.slice(0, 4) ?? []
  const storeId = product.store?.id
  useEffect(() => {
    if (storeId) trackView('PRODUCT_VIEW', storeId, product.id)
  }, [storeId, product.id])
  const distances = useStoreDistances()
  const crumbs: Crumb[] = [{ label: 'Inicio', to: '/' }]
  if (product.category) {
    crumbs.push({ label: product.category.name, to: categoryPath(product.category.slug) })
  }
  crumbs.push({ label: product.name })
  const hasFitment = product.universal || product.vehicleRules.length > 0
  const hasSpecs = product.specifications.length > 0

  return (
    <Container className="py-6 sm:py-8">
      <title>{`${product.name}${product.partNumber ? ` ${product.partNumber}` : ''} | Autopartco`}</title>
      <Breadcrumbs items={crumbs} className="mb-6" />

      {/* Tablet: galería y ficha lado a lado; móvil: imagen, ficha y compra apiladas. */}
      <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12">
        <div className="min-w-0 md:sticky md:top-[calc(var(--header-h)+1.5rem)] md:self-start">
          <Gallery product={product} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-col gap-2">
            <p className="ap-index">Ficha técnica{product.category ? ` / ${product.category.name}` : ''}</p>
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-page-title min-w-0 text-ap-ink">{product.name}</h1>
              {storeId ? (
                <ShareButton path={productPath(product.id)} title={product.name} storeId={storeId} productId={product.id} />
              ) : null}
            </div>
            <ProductRatingLine productId={product.id} />
            <AnsweredQuestionsLink productId={product.id} />
            {product.partNumber ? (
              <p className="flex flex-wrap items-center gap-x-2">
                <span className="ap-ref text-sm text-ap-ink">REF. {product.partNumber}</span>
                <CopyReference value={product.partNumber} />
              </p>
            ) : null}
          </div>
          <ProductFacts product={product} />
          <PurchasePanel product={product} />
        </div>
      </div>

      {hasFitment || hasSpecs || product.description ? (
        <div className="mt-12 grid gap-10 border-t border-ap-graphite pt-8 sm:mt-16 lg:grid-cols-2 lg:gap-12">
          <div className="flex min-w-0 flex-col gap-10">
            {hasFitment ? <CompatibilityTable product={product} /> : null}
            {product.description ? (
              <section aria-labelledby="descripcion" className="flex flex-col gap-2">
                <h2 id="descripcion" className="text-block-title text-ap-ink">
                  Descripción
                </h2>
                <p className="max-w-prose text-ap-ink">{product.description}</p>
              </section>
            ) : null}
          </div>
          {hasSpecs ? <Specifications product={product} /> : null}
        </div>
      ) : null}

      <div className="mt-12 sm:mt-16">
        <FrequentlyBought productId={product.id} />
      </div>

      <div className="mt-12 border-t border-ap-graphite pt-8 sm:mt-16">
        <ReviewsSection
          target={{ type: 'product', id: product.id }}
          id="opiniones"
          index="Producto / Opiniones"
          title="Opiniones de compradores"
          storeName={product.store?.name}
          emptyText="Aquí aparecen las opiniones de quienes ya recibieron este repuesto, para que comprar sea más fácil y seguro."
          action={<RateProductAction productId={product.id} productName={product.name} />}
        />
      </div>

      <div className="mt-12 border-t border-ap-graphite pt-8 sm:mt-16">
        <ProductQuestions productId={product.id} productName={product.name} storeName={product.store?.name} />
      </div>

      {ads.length + (related.data?.length ?? 0) > 0 ? (
        <section className="mt-12 sm:mt-16">
          <SectionHeader title="También te puede servir" />
          <ProductGrid className="lg:grid-cols-4">
            {ads.map((item, index) => (
              <SponsoredListing key={`ad:${item.listingKey}:${index}`} product={item} variant="card" />
            ))}
            {(related.data ?? []).map((item) => (
              <ProductCard key={item.listingKey} product={item} distanceKm={item.store ? distances.get(item.store.id) : undefined} />
            ))}
          </ProductGrid>
        </section>
      ) : null}
    </Container>
  )
}

function ProductSkeleton() {
  return (
    <Container className="py-6 sm:py-8">
      <span className="sr-only" role="status">
        Cargando repuesto
      </span>
      <div aria-hidden className="flex flex-col gap-6">
        <Skeleton className="h-4 w-64" />
        <div className="grid gap-8 md:grid-cols-2 lg:gap-12">
          <Skeleton className="aspect-[4/3] rounded-xl" />
          <div className="flex flex-col gap-4">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-9 w-5/6" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </Container>
  )
}

export default function ProductPage() {
  const { id = '' } = useParams()
  const product = useProduct(id)

  if (product.status === 'error') {
    if (isNotFoundError(product.error)) {
      return (
        <NotFoundContent
          title="No encontramos este repuesto"
          description="Puede que la tienda lo haya retirado o que ya no tenga existencias. Busca otra referencia o explora la categoría."
        />
      )
    }
    return (
      <Container className="py-10">
        <ErrorState title="No pudimos cargar este repuesto" onRetry={product.retry} />
      </Container>
    )
  }
  if (!product.data || product.isStale) return <ProductSkeleton />
  return <ProductDetail key={product.data.id} product={product.data} />
}
