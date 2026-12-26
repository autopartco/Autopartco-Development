import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { AddToCart } from '@/features/cart/components/add-to-cart'
import { useDistanceOrigin, useStoreDistances } from '@/features/location/hooks'
import { formatKm } from '@/features/location/lib/geo'
import { formatCOP } from '@/lib/format'
import type { Product } from '../../api/types'
import { AvailabilityLabel, BrandName, NoFitmentLabel, Price, RECOMMENDED_EXPLANATION, RecommendedMark, UniversalTag } from '../../components/product-meta'
import { ProductWhatsapp } from '../../components/store/product-whatsapp'
import { categoryPath, storePath, storeProductsPath } from '../../lib/paths'

/** Fila de la ficha técnica: etiqueta a la izquierda, dato a la derecha. */
function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-4 py-2.5 sm:grid-cols-[9rem_minmax(0,1fr)]">
      <dt className="text-sm text-ap-muted">{label}</dt>
      <dd className="min-w-0 text-sm text-ap-ink">{children}</dd>
    </div>
  )
}

function compatibilitySummary(product: Product): ReactNode {
  if (product.universal) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <UniversalTag />
        <span className="text-ap-muted">Sirve para cualquier vehículo</span>
      </span>
    )
  }
  const count = product.vehicleRules.length
  if (count === 0)
    return (
      <span className="text-ap-muted">
        <NoFitmentLabel />: confirma con la tienda
      </span>
    )
  return (
    <a href="#compatibilidad" className="font-medium text-ap-red underline-offset-4 hover:underline">
      {count === 1 ? '1 vehículo publicado' : `${count} vehículos publicados`}
    </a>
  )
}

/** Datos de identificación de la pieza en filas, como una ficha técnica. */
export function ProductFacts({ product }: { product: Product }) {
  return (
    <dl className="flex flex-col divide-y divide-ap-line border-y border-ap-line">
      {product.brand ? (
        <FactRow label="Marca">
          <BrandName brand={product.brand} />
        </FactRow>
      ) : null}
      {product.category ? (
        <FactRow label="Categoría">
          <Link to={categoryPath(product.category.slug)} className="underline-offset-4 hover:text-ap-red hover:underline">
            {product.category.name}
          </Link>
        </FactRow>
      ) : null}
      <FactRow label="Compatibilidad">{compatibilitySummary(product)}</FactRow>
    </dl>
  )
}

/** Precio, existencias, tienda y la acción principal (agregar al carrito), juntos. */
export function PurchasePanel({ product }: { product: Product }) {
  const distances = useStoreDistances()
  const origin = useDistanceOrigin()
  const distanceKm = product.store ? distances.get(product.store.id) : undefined
  return (
    <section aria-label="Precio y compra" className="flex flex-col gap-5 rounded-xl border border-ap-line-strong bg-ap-white p-5">
      <div className="flex flex-col gap-2">
        <Price product={product} size="lg" />
        {product.discountAmount ? (
          <p className="text-sm font-medium text-ap-red tabular-nums">
            Ahorras {formatCOP(product.discountAmount)}
            {product.promotionName ? ` con “${product.promotionName}”` : ''}
          </p>
        ) : null}
        {product.availability ? (
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            <AvailabilityLabel availability={product.availability} showQuantity />
            {product.availability.branchName ? <span className="text-ap-muted">en {product.availability.branchName}</span> : null}
          </p>
        ) : null}
        <ProductWhatsapp product={product} />
      </div>

      {product.store ? (
        <div className="flex flex-col gap-1 border-t border-ap-line pt-4">
          <p className="ap-index">Vendido por</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold text-ap-ink">
            <Link
              to={storePath(product.store.id)}
              className="underline decoration-ap-line-strong underline-offset-4 hover:text-ap-red hover:decoration-current"
            >
              {product.store.name}
              <span className="sr-only"> (ver perfil de la tienda)</span>
            </Link>
            {product.store.recommended ? <RecommendedMark /> : null}
          </p>
          <p className="flex flex-wrap gap-x-2 text-sm text-ap-muted">
            {product.store.city ? <span>{product.store.city}</span> : null}
            {distanceKm !== undefined ? (
              <span className="tabular-nums">
                · sede a {formatKm(distanceKm)}{origin ? ` de ${origin}` : ''}
              </span>
            ) : null}
          </p>
          {product.store.recommended ? <p className="text-xs text-ap-muted">{RECOMMENDED_EXPLANATION}</p> : null}
          <Link
            to={storeProductsPath(product.store.id)}
            className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline"
          >
            Ver más repuestos de esta tienda
          </Link>
        </div>
      ) : null}

      <AddToCart product={product} />
    </section>
  )
}
