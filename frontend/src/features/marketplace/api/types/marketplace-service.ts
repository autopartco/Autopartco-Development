import type {
  ServiceCategoryCount,
  ServiceDetail,
  ServiceSearchQuery,
  ServiceSearchResult,
} from '@/features/services/api/types'
import type { HomeData, HomeQuery, AdPlacementQuery } from './home'
import type { FrequentlyBoughtItem, Category, Product, StoreSummary, VehicleOption } from './product'
import type { ProductReviewEligibility, ReviewListQuery, ReviewPage, ReviewSummary, ReviewTarget, StoreReviewEligibility } from './review'
import type {
  FilterOptions,
  MarketplaceCapabilities,
  ProductPage,
  ProductQuery,
  SearchQuery,
  SearchResult,
  SearchSuggestions,
  StoreSearchQuery,
  StoreSearchResult,
} from './search'
import type { StoreBranch, StoreProfile } from './store'

export interface MarketplaceService {
  readonly capabilities: MarketplaceCapabilities
  searchProducts(query: ProductQuery): Promise<ProductPage>
  /** Motor de búsqueda v2: texto libre, filtros, facetas, cercanía y anuncios. */
  search(query: SearchQuery, signal?: AbortSignal): Promise<SearchResult>
  suggest(text: string, near?: { lat: number; lng: number }, signal?: AbortSignal): Promise<SearchSuggestions>
  /** `GET /marketplace/home`: una sola llamada con cifras, búsquedas populares, categorías, cercanos y destacados. */
  getHome(query: HomeQuery, signal?: AbortSignal): Promise<HomeData>
  /** `GET /marketplace/ads`: anuncios de una ubicación; vacío si no hay campañas activas. */
  listAds(query: AdPlacementQuery, signal?: AbortSignal): Promise<Product[]>
  getProduct(id: string): Promise<Product>
  getRelatedProducts(product: Product, limit: number): Promise<Product[]>
  /** `GET /marketplace/products/{id}/frequently-bought` (público): hasta 6 productos que se compran junto con este. */
  getFrequentlyBought(productId: string): Promise<FrequentlyBoughtItem[]>
  getFilterOptions(): Promise<FilterOptions>
  /** Catálogo de vehículos en cascada (público). */
  listVehicleMakes(): Promise<VehicleOption[]>
  listVehicleModels(makeId: string): Promise<VehicleOption[]>
  listVehicleVersions(modelId: string): Promise<VehicleOption[]>
  getCategories(): Promise<Category[]>
  listStores(): Promise<StoreSummary[]>
  /** 404 (`isNotFoundError`) si el almacén no está publicado. */
  getStoreProfile(storeId: string): Promise<StoreProfile>
  /** Sucursales activas del almacén publicado; 404 (`isNotFoundError`) si no está publicado. */
  listStoreBranches(storeId: string): Promise<StoreBranch[]>
  /** `GET /marketplace/{products|stores}/{id}/reviews/summary` (público). */
  getReviewSummary(target: ReviewTarget): Promise<ReviewSummary>
  /** `GET /marketplace/{products|stores}/{id}/reviews` (público). Páginas desde 1. */
  listReviews(target: ReviewTarget, query: ReviewListQuery): Promise<ReviewPage>
  /** `GET /marketplace/services/search`: un resultado por servicio (con la sucursal más cercana). */
  searchServices(query: ServiceSearchQuery, signal?: AbortSignal): Promise<ServiceSearchResult>
  /** `GET /marketplace/services/categories`: categorías con servicios publicados (opcionalmente de una ciudad). */
  listServiceCategories(cityCode?: string, signal?: AbortSignal): Promise<ServiceCategoryCount[]>
  /** `GET /marketplace/stores/search`: almacenes publicados por texto y ciudad. */
  searchStores(query: StoreSearchQuery, signal?: AbortSignal): Promise<StoreSearchResult>
  /** `GET /marketplace/services/{id}`; 404 (`isNotFoundError`) si el servicio no es visible. */
  getService(id: string, near?: { lat: number; lng: number }, signal?: AbortSignal): Promise<ServiceDetail>
  /** Con sesión: pedidos con los que puede calificar el producto, o su reseña existente. Sin sesión, nada elegible. */
  getProductReviewEligibility(productId: string): Promise<ProductReviewEligibility>
  /** Pedidos entregados del comprador con sesión que aún no tienen reseña; vacío sin sesión. */
  getReviewEligibility(storeId: string): Promise<StoreReviewEligibility>
}
