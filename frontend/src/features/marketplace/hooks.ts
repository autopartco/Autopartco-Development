import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAsync } from '@/lib/use-async'
import { getMarketplaceService } from './api/marketplace-service'
import type {
  AdPlacementQuery,
  HomeQuery,
  MarketplaceCapabilities,
  MarketplaceService,
  Product,
  ProductReviewEligibility,
  ProductQuery,
  ReviewListQuery,
  ReviewTarget,
  SearchQuery,
  SearchSuggestions,
  StoreReviewEligibility,
  StoreSearchQuery,
} from './api/types'
import { parseProductQuery, productQueryKey, toSearchParams as toProductSearchParams } from './lib/product-query'
import { parseSearchState, searchQueryKey, toSearchParams, type SearchState } from './lib/search-query'
import { parseStoreState, storeQueryKey, toStoreParams, type StoreState } from './lib/store-search-query'

function useMarketplace<T>(key: string, run: (service: MarketplaceService) => Promise<T>) {
  return useAsync(key, () => getMarketplaceService().then(run))
}

export function useCapabilities(): MarketplaceCapabilities | undefined {
  return useMarketplace('capabilities', async (service) => service.capabilities).data
}

export function useProductSearch(query: ProductQuery) {
  return useMarketplace(productQueryKey(query), (service) => service.searchProducts(query))
}

export function useListingSearch(query: SearchQuery) {
  return useMarketplace(searchQueryKey(query), (service) => service.search(query))
}

/** Almacenes por texto y ciudad (pestaña «Tiendas»). */
export function useStoreSearch(query: StoreSearchQuery) {
  return useMarketplace(storeQueryKey(query), (service) => service.searchStores(query))
}

/** Estado de la pestaña «Tiendas» guardado en la URL (`/buscar?tab=stores&...`). */
export function useStoreState() {
  const [searchParams, setSearchParams] = useSearchParams()
  const state = parseStoreState(searchParams)

  const update = useCallback(
    (patch: Partial<StoreState>) => {
      const paging = patch.page !== undefined
      setSearchParams((current) => toStoreParams({ ...parseStoreState(current), page: 1, ...patch }), {
        replace: !paging,
        preventScrollReset: !paging,
      })
    },
    [setSearchParams],
  )

  return [state, update] as const
}

/**
 * Sugerencias del buscador: espera 200 ms tras la última tecla, cancela la petición anterior, guarda cada término en memoria y
 * no consulta con menos de 2 letras. Un fallo simplemente no muestra sugerencias.
 */
export function useSearchSuggestions(text: string, near: { lat: number; lng: number } | undefined, enabled: boolean) {
  const trimmed = text.trim()
  const lat = near?.lat
  const lng = near?.lng
  const [state, setState] = useState<{ key: string; data: SearchSuggestions } | undefined>()
  const key = `${trimmed.toLowerCase()}|${lat ?? ''}|${lng ?? ''}`
  const active = enabled && trimmed.length >= 2
  const cached = active ? SUGGESTION_CACHE.get(key) : undefined

  useEffect(() => {
    // Término ya consultado: responde al instante, sin espera ni petición.
    if (!active || SUGGESTION_CACHE.has(key)) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      getMarketplaceService()
        .then((service) => service.suggest(trimmed, lat !== undefined && lng !== undefined ? { lat, lng } : undefined, controller.signal))
        .then(
          (data) => {
            if (controller.signal.aborted) return
            rememberSuggestions(key, data)
            setState({ key, data })
          },
          () => {
            if (!controller.signal.aborted) setState({ key, data: { suggestions: [], products: [], services: [], serviceCategories: [], stores: [] } })
          },
        )
    }, 200)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [active, key, trimmed, lat, lng])

  const data = cached ?? (active && state?.key === key ? state.data : undefined)
  return { data, loading: active && !data }
}

/** Caché en memoria por término (máx. 50): los términos repetidos responden sin red. */
const SUGGESTION_CACHE = new Map<string, SearchSuggestions>()
function rememberSuggestions(key: string, data: SearchSuggestions) {
  SUGGESTION_CACHE.set(key, data)
  // Al llegar al tope se vacía y se vuelve a llenar con lo que se use.
  if (SUGGESTION_CACHE.size > 50) {
    SUGGESTION_CACHE.clear()
    SUGGESTION_CACHE.set(key, data)
  }
}

/** Datos del inicio en una sola llamada; la clave incluye el punto (redondeado) para no repetir peticiones. */
export function useHome(query: HomeQuery) {
  const key = `home:${query.lat ?? ''},${query.lng ?? ''}:${query.cityCode ?? ''}`
  return useMarketplace(key, (service) => service.getHome(query))
}

/** Anuncios de categoría o producto; un fallo o una lista vacía simplemente no muestran nada. */
export function useAds(query: AdPlacementQuery | undefined) {
  const key = !query ? 'ads:none' : query.placement === 'CATEGORY_TOP' ? `ads:category:${query.categoryId}` : `ads:product:${query.productId}`
  return useMarketplace(key, (service) => (query ? service.listAds(query).catch(() => []) : Promise.resolve([])))
}

export function useProduct(id: string) {
  return useMarketplace(`product:${id}`, (service) => service.getProduct(id))
}

export function useRelatedProducts(product: Product | undefined, limit = 4) {
  return useMarketplace(`related:${product?.id ?? 'none'}:${limit}`, (service) =>
    product ? service.getRelatedProducts(product, limit) : Promise.resolve([]),
  )
}

/** Productos que se compran junto con este; un fallo no estorba la ficha (la sección simplemente no se muestra). */
export function useFrequentlyBought(productId: string) {
  return useMarketplace(`frequently-bought:${productId}`, (service) => service.getFrequentlyBought(productId).catch(() => []))
}

export function useFilterOptions() {
  return useMarketplace('filter-options', (service) => service.getFilterOptions())
}

const NO_VEHICLE_KEY = 'vehicles:none'

/** Catálogo de vehículos en cascada: cada nivel se pide al elegir el anterior y queda en caché. */
export function useVehicleMakes() {
  return useMarketplace('vehicles:makes', (service) => service.listVehicleMakes())
}

export function useVehicleModels(makeId: string | undefined) {
  return useMarketplace(makeId ? `vehicles:models:${makeId}` : NO_VEHICLE_KEY, (service) =>
    makeId ? service.listVehicleModels(makeId) : Promise.resolve([]),
  )
}

export function useVehicleVersions(modelId: string | undefined) {
  return useMarketplace(modelId ? `vehicles:versions:${modelId}` : NO_VEHICLE_KEY, (service) =>
    modelId ? service.listVehicleVersions(modelId) : Promise.resolve([]),
  )
}

/** «Renault Duster 2.0 4x4» a partir de los ids del filtro; `undefined` mientras se resuelven los nombres. */
export function useVehicleFilterLabel(selection: { makeId?: string; modelId?: string; versionId?: string }): string | undefined {
  const makes = useVehicleMakes()
  const models = useVehicleModels(selection.makeId)
  const versions = useVehicleVersions(selection.modelId)
  if (!selection.makeId) return undefined
  const make = makes.data?.find((item) => item.id === selection.makeId)
  if (!make) return undefined
  const model = selection.modelId && !models.isStale ? models.data?.find((item) => item.id === selection.modelId) : undefined
  const version = selection.versionId && !versions.isStale ? versions.data?.find((item) => item.id === selection.versionId) : undefined
  return [make.name, model?.name, version?.name].filter(Boolean).join(' ')
}

export function useCategories() {
  return useMarketplace('categories', (service) => service.getCategories())
}

export function useStores() {
  return useMarketplace('stores', (service) => service.listStores())
}

export function useStoreProfile(storeId: string) {
  return useMarketplace(`store-profile:${storeId}`, (service) => service.getStoreProfile(storeId))
}

/** Sucursales públicas; un fallo no tumba el perfil: las secciones que las usan simplemente no se muestran. */
export function useStoreBranches(storeId: string | undefined) {
  return useMarketplace(`store-branches:${storeId ?? 'none'}`, (service) =>
    storeId ? service.listStoreBranches(storeId) : Promise.resolve([]),
  )
}

/** Resumen de reseñas (promedio, distribución, categorías, insignias) de un producto o almacén. */
export function useReviewSummary(target: ReviewTarget) {
  return useMarketplace(`review-summary:${target.type}:${target.id}`, (service) => service.getReviewSummary(target))
}

export function useReviews(target: ReviewTarget, query: ReviewListQuery) {
  return useMarketplace(
    `reviews:${target.type}:${target.id}:${query.page}:${query.sort}:${query.stars ?? ''}:${query.withComment}`,
    (service) => service.listReviews(target, query),
  )
}

/** Si la persona con sesión puede calificar el producto; un fallo se trata como «no puede». */
export function useProductReviewEligibility(productId: string, sessionKey: string | undefined) {
  return useMarketplace(`product-review-eligibility:${productId}:${sessionKey ?? 'anon'}`, (service) =>
    sessionKey
      ? service.getProductReviewEligibility(productId).catch((): ProductReviewEligibility => ({ eligibleOrderIds: [] }))
      : Promise.resolve<ProductReviewEligibility>({ eligibleOrderIds: [] }),
  )
}

/** Pedidos con los que el comprador puede calificar; la clave incluye la sesión para no reutilizar la de otro usuario. */
export function useReviewEligibility(storeId: string, sessionKey: string | undefined) {
  return useMarketplace(`store-review-eligibility:${storeId}:${sessionKey ?? 'anon'}`, (service) =>
    sessionKey
      ? service.getReviewEligibility(storeId).catch((): StoreReviewEligibility => ({ eligibleOrderIds: [] }))
      : Promise.resolve<StoreReviewEligibility>({ eligibleOrderIds: [] }),
  )
}

/**
 * Estado de búsqueda guardado en la URL. `fixedCategory` viene de rutas como
 * `/categoria/:slug` y no se escribe en los query params.
 */
export function useProductQueryState(fixedCategory?: string) {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = parseProductQuery(searchParams, fixedCategory)

  const update = useCallback(
    (patch: Partial<ProductQuery>, options: { keepPage?: boolean } = {}) => {
      setSearchParams(
        (current) => {
          const next = { ...parseProductQuery(current, fixedCategory), ...patch }
          if (!options.keepPage) next.page = 1
          return toProductSearchParams(next, { omitCategory: Boolean(fixedCategory) })
        },
        // Los filtros reemplazan la entrada del historial; cambiar de página crea una nueva.
        { replace: !options.keepPage, preventScrollReset: !options.keepPage },
      )
    },
    [fixedCategory, setSearchParams],
  )

  return [query, update] as const
}

/**
 * Estado del motor de búsqueda v2 guardado en la URL (`/buscar?...`). `fixedCategory` viene de
 * `/categoria/:slug` y no se escribe en los parámetros.
 */
export function useSearchState(fixedCategory?: string) {
  const [searchParams, setSearchParams] = useSearchParams()
  const state = parseSearchState(searchParams, fixedCategory)

  const update = useCallback(
    (patch: Partial<SearchState>, options: { keepPage?: boolean } = {}) => {
      setSearchParams(
        (current) => {
          const next = { ...parseSearchState(current, fixedCategory), ...patch }
          if (!options.keepPage) next.page = 1
          return toSearchParams(next, { omitCategory: Boolean(fixedCategory) })
        },
        { replace: !options.keepPage, preventScrollReset: !options.keepPage },
      )
    },
    [fixedCategory, setSearchParams],
  )

  return [state, update] as const
}
