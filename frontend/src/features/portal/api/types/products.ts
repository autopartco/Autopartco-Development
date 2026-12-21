export interface ProductImage {
  id: string
  /** Original. */
  url: string
  /** Variante de 400 px (listados pequeños). */
  thumbUrl: string
  /** Variante de 800 px (tarjetas). */
  cardUrl: string
  isMain: boolean
  displayOrder: number
  createdAt: string
}

/** Elemento del catálogo de vehículos en cascada (`GET /marketplace/vehicles/...`). */
export interface VehicleMake {
  id: string
  name: string
}
export interface VehicleModel {
  id: string
  name: string
}
export interface VehicleVersion {
  id: string
  label: string
}

/** Regla de entrada: nivel ausente = «todos»; `versionId` exige `modelId`. */
export interface VehicleRuleInput {
  makeId: string
  modelId?: string
  versionId?: string
}

/** `VehicleRuleResponse`: la regla con nombres legibles; los niveles «todos» vienen en `null`. */
export interface VehicleRule {
  makeId: string
  makeName: string
  modelId: string | null
  modelName: string | null
  versionId: string | null
  versionLabel: string | null
}

/** Detalle de `VEHICLE_RULE_INVALID` (400): `index` es la posición en `vehicleRules`. */
export interface VehicleRuleErrorDetail {
  index: number
  field: string
  code: string
  message: string
}

/** Detalle de `PRODUCT_NOT_PUBLISHABLE` (409): qué falta para publicar. */
export type PublishBlockerCode = 'NO_IMAGES' | 'NO_VEHICLES' | 'MANUFACTURER_INVALID' | 'SUBSCRIPTION_INACTIVE'
export interface PublishBlocker {
  code: PublishBlockerCode
  message: string
}

/** Códigos de error de producto que las pantallas distinguen (`ApiError.code`). */
export type ProductErrorCode =
  | 'VEHICLE_RULE_INVALID'
  | 'PRODUCT_NOT_PUBLISHABLE'
  | 'MANUFACTURER_SIMILAR'
  | 'MANUFACTURER_PENDING_LIMIT'
  | 'MANUFACTURER_NAME_UNAVAILABLE'

/** `ProductResponse`: una fila por (producto, sucursal). */
export interface ProductRow {
  id: string
  storeId: string
  branchId: string
  branchName: string
  name: string
  sku: string | null
  partNumber: string | null
  description: string
  price: number
  effectivePrice: number
  discountAmount: number
  appliedPromotionName: string | null
  quantity: number
  manufacturerId: string
  /** Visible aunque el fabricante esté pendiente de aprobación. */
  manufacturerName: string
  manufacturerApproved: boolean
  categoryId: string
  state: 'ACTIVE' | 'INACTIVE'
  attributes: Record<string, unknown>
  /** No depende del vehículo: aparece en cualquier búsqueda por vehículo y no lleva reglas. */
  universal: boolean
  vehicleRules: VehicleRule[]
  images: ProductImage[]
  /** Umbral de stock bajo del listado si el servidor lo envía; sin él se usa `DEFAULT_MIN_STOCK`. */
  minStock?: number | null
}

/** Umbral de stock bajo cuando el listado no tiene uno propio (igual que el servidor). */
export const DEFAULT_MIN_STOCK = 3

/** Listado inicial del alta multi-sucursal: sin `price`, toma el precio general del producto. */
export interface ProductListingInput {
  branchId: string
  quantity: number
  price?: number
}

/** `ProductListingRequest` de `POST …/products/{productId}/listings`. */
export interface ProductListingAddInput {
  branchId: string
  price: number
  stock: number
}

export type ProductBulkAction = 'PUBLISH' | 'UNPUBLISH' | 'DELETE' | 'PRICE'
export type ProductBulkPriceMode = 'PERCENT' | 'AMOUNT'

/**
 * `POST /stores/{id}/products/bulk` (1 a 500 productos). `PRICE` exige `branchId`, `priceMode` y `value`:
 * `PERCENT` es una variación con signo (-90 a +500; negativo baja) y `AMOUNT` es el nuevo precio absoluto
 * en pesos (> 0). Atómico: 404 `LISTING_NOT_FOUND` si algún producto no está en la sucursal,
 * 400 `INVALID_PRICE_VALUE` / `INVALID_PRICE` si el valor o el precio resultante no es válido.
 */
export interface ProductBulkInput {
  productIds: string[]
  action: ProductBulkAction
  branchId?: string
  priceMode?: ProductBulkPriceMode
  value?: number
}

/** Resultado de la acción masiva: `skipped` lista los productos que no se tocaron y por qué. */
export interface ProductBulkResult {
  affected: number
  skipped: { productId: string; code: string }[]
}

/** `ProductOptionsResponse` (`GET /marketplace/product-options`, público). */
export interface ProductOptions {
  manufacturers: { id: string; name: string }[]
  categories: { id: string; code: string }[]
}

/** `StoreManufacturerResponse`: fabricante aprobado o pendiente de revisión propio del almacén. */
export interface StoreManufacturer {
  id: string
  name: string
  approved: boolean
}

/** `ManufacturerSearchResult`: coincidencia aproximada, `similarity` entre 0 y 1. */
export interface ManufacturerMatch extends StoreManufacturer {
  similarity: number
}

/** `StoreManufacturerRequest`. */
export interface ManufacturerCreateInput {
  name: string
  /** `true` cuando el usuario confirma que no es ninguno de los parecidos. */
  confirmNew?: boolean
}

/**
 * Parte `data` de `POST /stores/{id}/products` (multipart). Exactamente uno de `manufacturerId` /
 * `newManufacturerName`. Las imágenes viajan aparte (`images`, orden = orden de galería).
 */
export interface ProductCreateInput {
  /** Alta en una sucursal: `branchId` + `quantity`. Para varias, usa `listings` (uno u otro). */
  branchId?: string
  name: string
  sku?: string
  partNumber?: string
  description: string
  price: number
  quantity?: number
  /** Una entrada por sucursal, sin repetir (1 a número de sucursales). */
  listings?: ProductListingInput[]
  categoryId: string
  manufacturerId?: string
  newManufacturerName?: string
  /** `true` cuando el usuario confirmó que el fabricante nuevo no es ninguno de los parecidos. */
  confirmNewManufacturer?: boolean
  /** Con `universal: true` no se envían reglas (400 `VALIDATION_ERROR` si llegan). */
  universal: boolean
  vehicleRules: VehicleRuleInput[]
  attributes?: Record<string, unknown>
  /** Posición en `images` de la imagen principal. */
  mainImageIndex?: number
  /** Crear y publicar en la misma petición. */
  publish: boolean
}

/** Parte `data` de `PATCH …/products/{productId}` (multipart): solo los campos presentes cambian. */
export interface ProductUpdateInput {
  name?: string
  sku?: string
  partNumber?: string
  description?: string
  price?: number
  quantity?: number
  categoryId?: string
  manufacturerId?: string
  newManufacturerName?: string
  confirmNewManufacturer?: boolean
  /** Pasar a `true` borra las reglas del servidor. */
  universal?: boolean
  /** Reemplaza el conjunto completo de reglas. */
  vehicleRules?: VehicleRuleInput[]
  attributes?: Record<string, unknown>
  publish?: boolean
  removeImageIds?: string[]
  /** Ids existentes y `new:<i>` (índice en `newImages`), en el orden final de la galería. */
  imageOrder?: string[]
  /** Id existente o `new:<i>`. */
  mainImage?: string
}
