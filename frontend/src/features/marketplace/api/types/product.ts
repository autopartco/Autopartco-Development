/**
 * Modelo de UI del marketplace. Es independiente de los DTO del backend: cada
 * implementación de `MarketplaceService` mapea su origen a estos tipos.
 * Los campos opcionales se muestran solo cuando el servicio los devuelve.
 */

export interface Category {
  id: string
  slug: string
  name: string
  description?: string
  productCount?: number
}

export interface Brand {
  id: string
  name: string
  /** `false` = fabricante pendiente de aprobación: su nombre se muestra igual, con un aviso. */
  approved?: boolean
}

/** Regla de compatibilidad: un nivel en `null` significa «todos» (todos los modelos / todas las versiones). */
export interface VehicleRule {
  makeId: string
  makeName: string
  modelId: string | null
  modelName: string | null
  versionId: string | null
  versionLabel: string | null
}

/** Opción del catálogo de vehículos en cascada (marca, modelo o versión). */
export interface VehicleOption {
  id: string
  name: string
}

/** Variantes de una imagen: miniatura (400), tarjeta (800) y original para el detalle. */
export interface ProductImage {
  url: string
  thumbUrl: string
  cardUrl: string
}

export interface StoreSummary {
  id: string
  name: string
  city?: string
  /**
   * Distintivo "Recomendado": tiendas con buen servicio y respuesta en Autopartco.
   * Todas las tiendas están verificadas, así que eso no se marca. Lo informa el servidor;
   * cómo se gana o se pierde no lo decide el frontend.
   */
  recommended?: boolean
  logoUrl?: string
  productCount?: number
}

export type AvailabilityStatus = 'in_stock' | 'low_stock' | 'out_of_stock'

export interface Availability {
  status: AvailabilityStatus
  quantity?: number
  branchName?: string
}

export interface Specification {
  label: string
  value: string
}

export interface Product {
  id: string
  /** Clave única del listado (producto + sucursal); úsala como `key` en listas. */
  listingKey: string
  /** Sucursal del listado; el carrito y el checkout la envían al servidor. En datos mock es el id de la tienda. */
  branchId?: string
  name: string
  partNumber?: string
  description?: string
  /** Precio final que cobra la tienda (ya con promociones aplicadas por el servidor). */
  price: number
  /** Precio antes de la promoción, si el servidor informa un descuento. */
  listPrice?: number
  discountAmount?: number
  promotionName?: string
  /**
   * Audiencia de la promoción aplicada (`ALL`, `PLATFORM_FREQUENT`, `STORE_*`). Si no es `ALL`, el precio es un precio
   * para clientes frecuentes. El servidor decide a quién aplica; aquí solo se etiqueta.
   */
  promotionAudience?: string
  images: ProductImage[]
  category?: Category
  brand?: Brand
  store?: StoreSummary
  availability?: Availability
  /** No depende del vehículo: aparece en cualquier búsqueda por vehículo. */
  universal: boolean
  vehicleRules: VehicleRule[]
  specifications: Specification[]
  /** Crédito de la foto principal (pie de imagen); `undefined` si el servidor no lo envía. */
  photoCredit?: string
  /** Solo en la búsqueda: distancia en km a la sede, cuando se envió la ubicación. */
  distanceKm?: number
  /** Solo en la búsqueda: es un anuncio pagado; debe llevar la etiqueta «Patrocinado». */
  sponsored?: boolean
  /** Token firmado del anuncio para registrar impresión y clic. */
  adImpressionToken?: string
  /** Promedio de reseñas del producto (un decimal); `undefined` sin reseñas. Nunca se muestra «0,0». */
  rating?: number
  /** Reseñas visibles del producto. */
  reviewCount?: number
}

/** Por qué se sugiere: pedidos reales, mismo vehículo o misma categoría. */
export type FrequentlyBoughtReason = 'ORDERS' | 'COMPATIBILITY' | 'CATEGORY'

export interface FrequentlyBoughtItem {
  productId: string
  name: string
  price: number
  image?: string
  reason: FrequentlyBoughtReason
}
