import type { components } from '@/lib/api-schema'

/**
 * DTO públicos del marketplace, generados desde el contrato OpenAPI (`docs/api/openapi.json`).
 * UUID -> string, BigDecimal -> number, LocalDateTime -> string ISO.
 */
type Schemas = components['schemas']

/** `thumbUrl` (400 px) y `cardUrl` (800 px) son variantes de `url` (original, detalle). */
export type ProductImageResponseDto = Schemas['ProductImageResponse']

/**
 * core/catalog/ProductResponse.java. Representa un listado: producto en una sucursal.
 * `appliedPromotionAudience` distinto de `ALL` significa precio para un segmento de compradores.
 * `manufacturerName` es visible aunque el fabricante esté pendiente de aprobación.
 * `universal`: producto que no depende del vehículo (sin reglas).
 */
export type ProductResponseDto = Schemas['ProductResponse']

export type ManufacturerOptionDto = Schemas['ProductOptionsResponseManufacturerOption']

export type CategoryOptionDto = Schemas['ProductOptionsResponseCategoryOption']

export type ProductOptionsResponseDto = Schemas['ProductOptionsResponse']

/** Regla de compatibilidad con nombres; los niveles «todos» vienen en `null`. */
export type VehicleRuleResponseDto = Schemas['VehicleRuleResponse']

/** GET /marketplace/vehicles/makes, /makes/{id}/models */
export type VehicleNameOptionDto = Schemas['VehicleOption']

/** GET /marketplace/vehicles/models/{id}/versions */
export type VehicleVersionOptionDto = Schemas['VersionOption']

/** core/organization/StoreResponse.java */
export type StoreResponseDto = Schemas['StoreResponse']

/** `marketplace/stores/StorePublicProfile`. `logoUrl`/`bannerUrl` son rutas de la API con `?v=` o `null`. */
export type StorePublicProfileDto = Schemas['StorePublicProfile']

/** `core/organization/PublicBranches.PublicBranch` (`GET /marketplace/stores/{id}/branches`). `approximate`: el punto es el centro de la ciudad o del barrio, no la puerta del almacén. */
export type PublicBranchDto = Schemas['PublicBranchesPublicBranch']

/** `marketplace/reviews/ReviewSummary`. `distribution` trae siempre las claves "1"…"5". */
export type ReviewSummaryDto = Schemas['ReviewSummary']

/** `marketplace/reviews/ProductReviewResponse` y `StoreReviewResponse` (esta añade `authorName`, igual a `author`). */
export type ReviewResponseDto = Schemas['ProductReviewResponse']

/** `marketplace/reviews/ProductReviewEligibility`. */
export type ProductReviewEligibilityDto = Schemas['ProductReviewEligibility']

/**
 * `marketplace/catalog/SearchResponse.Item`: el producto al mismo nivel, más distancia y datos del anuncio.
 * El esquema solo trae los campos propios (el producto sale aplanado con `@JsonUnwrapped`), así que se compone.
 */
export type SearchItemDto = ProductResponseDto & Schemas['SearchResponseItem']

/** `marketplace/catalog/SearchResponse` (página desde 0). Franja de servicios y pestaña sugerida: el servidor los omite si son nulos. */
export type SearchResponseDto = Omit<Schemas['SearchResponse'], 'items' | 'sponsored'> & {
  items: SearchItemDto[]
  sponsored: SearchItemDto[]
}

/** `marketplace/home/HomeResponse` (`GET /marketplace/home`). */
export type HomeResponseDto = Omit<Schemas['HomeResponse'], 'nearby' | 'featured'> & {
  nearby: SearchItemDto[]
  featured: SearchItemDto[]
}

/** `GET /marketplace/ads` (CATEGORY_TOP y PRODUCT_RELATED). */
export type AdsResponseDto = Omit<Schemas['MarketplaceAdsControllerAdsResponse'], 'items'> & {
  items: SearchItemDto[]
}

/** `core/search/Suggestions.Result` */
export type SuggestResponseDto = Schemas['SuggestionsResult']

/** `core/search/StoreSearchItem` */
export type StoreSearchItemDto = Schemas['StoreSearchItem']

/** `GET /marketplace/stores/search` (página desde 0). */
export type StoreSearchResponseDto = Schemas['StoreSearchControllerResponse']

export type StoresStripDto = Schemas['SearchResponseStores']

/** `shared/web/PageResponse` (páginas desde 1). */
export type PageResponseDto<T> = Omit<Schemas['PageResponseBooking'], 'items'> & { items: T[] }
