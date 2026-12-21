import type { BusinessType } from '../types'

/**
 * Implementación contra el backend real. Usa SOLO los endpoints públicos existentes
 * (marketplace/catalog/ProductBrowseController y marketplace/stores/StoreBrowseController).
 * `baseUrl` incluye el prefijo `ApiPaths.BASE` (`/api/v1`). Todas estas rutas son públicas
 * (`WebSecurityConfig.PUBLIC_ROUTES`).
 */
export const PATHS = {
  products: '/marketplace/products',
  search: '/marketplace/search',
  suggest: '/marketplace/search/suggest',
  home: '/marketplace/home',
  ads: '/marketplace/ads',
  product: (id: string) => `/marketplace/products/${encodeURIComponent(id)}`,
  frequentlyBought: (id: string) => `/marketplace/products/${encodeURIComponent(id)}/frequently-bought`,
  options: '/marketplace/product-options',
  categories: '/marketplace/product-options/categories',
  vehicleMakes: '/marketplace/vehicles/makes',
  vehicleModels: (makeId: string) => `/marketplace/vehicles/makes/${encodeURIComponent(makeId)}/models`,
  vehicleVersions: (modelId: string) => `/marketplace/vehicles/models/${encodeURIComponent(modelId)}/versions`,
  stores: '/marketplace/stores',
  storeAsset: (storeId: string, assetType: 'logo' | 'banner') =>
    `/marketplace/stores/${encodeURIComponent(storeId)}/brand/${assetType}`,
  store: (storeId: string) => `/marketplace/stores/${encodeURIComponent(storeId)}`,
  storeBranches: (storeId: string) => `/marketplace/stores/${encodeURIComponent(storeId)}/branches`,
  storeReviews: (storeId: string) => `/marketplace/stores/${encodeURIComponent(storeId)}/reviews`,
  storeSearch: '/marketplace/stores/search',
  serviceSearch: '/marketplace/services/search',
  serviceCategories: '/marketplace/services/categories',
  service: (id: string) => `/marketplace/services/${encodeURIComponent(id)}`,
} as const

export const BUSINESS_TYPES: readonly BusinessType[] = ['PARTS', 'SERVICES', 'BOTH']
