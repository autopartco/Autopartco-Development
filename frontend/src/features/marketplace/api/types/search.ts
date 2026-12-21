import type { ServicesStrip, ServiceSuggestion } from '@/features/services/api/types'
import type { Brand, Category, Product } from './product'
import type { BusinessType, ServiceCategory } from './store'

export type SortOption = 'relevance' | 'price_asc' | 'price_desc'

export interface ProductQuery {
  q: string
  category?: string
  brands: string[]
  store?: string
  /** Sucursal de `store`; el servidor deja solo el inventario publicado de esa sede. */
  branch?: string
  /** Filtro por vehículo: el modelo exige la marca y la versión exige el modelo. */
  makeId?: string
  modelId?: string
  versionId?: string
  minPrice?: number
  maxPrice?: number
  inStockOnly: boolean
  recommendedOnly: boolean
  sort: SortOption
  page: number
  pageSize: number
}

export type SearchSort = 'relevance' | 'price_asc' | 'price_desc' | 'nearest' | 'newest' | 'rating' | 'product_rating' | 'name'

/** Consulta del motor de búsqueda (`GET /marketplace/search`). `page` va desde 1. */
export interface SearchQuery {
  q: string
  /** Slug o id de categoría; el servicio lo resuelve a `categoryId`. */
  category?: string
  manufacturers: string[]
  makeId?: string
  modelId?: string
  versionId?: string
  year?: number
  minPrice?: number
  maxPrice?: number
  inStock: boolean
  onSale: boolean
  store?: string
  cityCode?: string
  lat?: number
  lng?: number
  radiusKm?: number
  /** Calificación mínima de la tienda (1–5). */
  minRating?: number
  /** Calificación mínima del producto (1–5). */
  minProductRating?: number
  universal: boolean
  sort: SearchSort
  page: number
  pageSize: number
  /** `false` desactiva la interpretación del texto (al quitar un chip). */
  interpret: boolean
}

export interface InterpretedQuery {
  text: string
  makeId?: string
  makeName?: string
  modelId?: string
  modelName?: string
  year?: number
  cityCode?: string
  cityName?: string
  reference?: string
  /** El texto expresa intención de servicio («alineación», «cambio de aceite»). */
  serviceCategory?: ServiceCategory
}

export interface IdFacet {
  id: string
  name: string
  count: number
}

export interface SearchFacets {
  categories: IdFacet[]
  manufacturers: IdFacet[]
  cities: { code: string; name: string; count: number }[]
  price?: { min: number; max: number }
  inStock: number
  onSale: number
}

export interface SearchResult {
  items: Product[]
  /** Anuncios que van arriba de los resultados. */
  sponsored: Product[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  /** Sin coincidencias exactas: son resultados parecidos. */
  fuzzy: boolean
  interpreted?: InterpretedQuery
  facets?: SearchFacets
  /** Franja de hasta 4 servicios de la búsqueda unificada; solo con texto de búsqueda. */
  services?: ServicesStrip
  /** El servidor sugiere abrir la pestaña de servicios (intención clara de servicio). */
  suggestedTab?: 'services'
  /** Franja de hasta 4 almacenes de la búsqueda unificada; solo con texto de búsqueda. */
  stores?: StoresStrip
}

export type SuggestionKind = 'CATEGORY' | 'MANUFACTURER' | 'VEHICLE' | 'QUERY'

export interface SearchSuggestions {
  suggestions: { term: string; kind: SuggestionKind }[]
  products: Product[]
  /** Hasta 3 servicios que coinciden con el texto. */
  services: ServiceSuggestion[]
  /** Hasta 2 categorías de servicio que coinciden con el texto. */
  serviceCategories: ServiceCategory[]
  /** Hasta 3 almacenes que coinciden con el texto. */
  stores: StoreSuggestion[]
}

/** Almacén sugerido en el autocompletado (`city` puede faltar). */
export interface StoreSuggestion {
  id: string
  name: string
  logoUrl?: string
  city?: string
}

/** Almacén de los resultados (`GET /marketplace/stores/search`); todo viene del servidor. */
export interface StoreSearchItem {
  id: string
  name: string
  logoUrl?: string
  description?: string
  cities: string[]
  branchCount: number
  /** `average` es `null` sin reseñas. */
  rating: { average: number | null; count: number }
  businessType: BusinessType
  publishedProducts: number
  activeServices: number
}

export interface StoreSearchQuery {
  q: string
  cityCode?: string
  /** Desde 1 (el cliente la envía desde 0). */
  page: number
  pageSize: number
}

export interface StoreSearchResult {
  items: StoreSearchItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface StoresStrip {
  items: StoreSearchItem[]
  total: number
}

export interface ProductPage {
  items: Product[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface FilterOptions {
  categories: Category[]
  brands: Brand[]
  priceRange?: { min: number; max: number }
}

export type FilterKey =
  | 'category'
  | 'brand'
  | 'vehicle'
  | 'price'
  | 'availability'
  | 'recommendedStore'
  | 'store'

/**
 * Qué puede resolver el origen de datos. La UI solo muestra los controles que
 * el servicio soporta, en lugar de fingir búsquedas o filtros.
 */
export interface MarketplaceCapabilities {
  textSearch: boolean
  sorting: boolean
  pagination: boolean
  filters: ReadonlySet<FilterKey>
}
