import type { components } from '@/lib/api-schema'
import type { NoNull } from './util'

type Schemas = components['schemas']

/** `ProductImageResponse`: `url` es el original; `thumbUrl` (400 px) para listados pequeños, `cardUrl` (800 px) para tarjetas. */
export type ProductImage = Schemas['ProductImageResponse']

/** Elemento del catálogo de vehículos en cascada (`GET /marketplace/vehicles/...`). */
export type VehicleMake = Schemas['VehicleOption']
export type VehicleModel = Schemas['VehicleOption']
export type VehicleVersion = Schemas['VersionOption']

/**
 * Regla de entrada: nivel ausente = «todos»; `versionId` exige `modelId`. (El contrato marca `modelId` y
 * `versionId` como obligatorios; el frontend los omite para «todos».)
 */
export type VehicleRuleInput = Omit<Schemas['VehicleRuleRequest'], 'modelId' | 'versionId'> & {
  modelId?: string
  versionId?: string
}

/** `VehicleRuleResponse`: la regla con nombres legibles; los niveles «todos» vienen en `null`. */
export type VehicleRule = Schemas['VehicleRuleResponse']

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

/**
 * `ProductResponse`: una fila por (producto, sucursal). `manufacturerName` es visible aunque el fabricante esté
 * pendiente de aprobación; `universal` no depende del vehículo: aparece en cualquier búsqueda por vehículo y no
 * lleva reglas. `minStock` (umbral de stock bajo del listado) no está en el contrato: sin él se usa
 * `DEFAULT_MIN_STOCK`.
 */
export type ProductRow = Omit<Schemas['ProductResponse'], 'state'> & {
  state: 'ACTIVE' | 'INACTIVE'
  minStock?: number | null
}

/** Umbral de stock bajo cuando el listado no tiene uno propio (igual que el servidor). */
export const DEFAULT_MIN_STOCK = 3

/** Listado inicial del alta multi-sucursal: sin `price`, toma el precio general del producto. */
export type ProductListingInput = NoNull<Schemas['ProductCreateRequestListing']>

/** `ProductListingRequest` de `POST …/products/{productId}/listings`. */
export type ProductListingAddInput = Schemas['ProductListingRequest']

export type ProductBulkAction = 'PUBLISH' | 'UNPUBLISH' | 'DELETE' | 'PRICE'
export type ProductBulkPriceMode = 'PERCENT' | 'AMOUNT'

/**
 * `POST /stores/{id}/products/bulk` (1 a 500 productos). `PRICE` exige `branchId`, `priceMode` y `value`:
 * `PERCENT` es una variación con signo (-90 a +500; negativo baja) y `AMOUNT` es el nuevo precio absoluto
 * en pesos (> 0). Atómico: 404 `LISTING_NOT_FOUND` si algún producto no está en la sucursal,
 * 400 `INVALID_PRICE_VALUE` / `INVALID_PRICE` si el valor o el precio resultante no es válido.
 */
export type ProductBulkInput = Omit<NoNull<Schemas['BulkProductRequest']>, 'action' | 'priceMode'> & {
  action: ProductBulkAction
  priceMode?: ProductBulkPriceMode
}

/** Resultado de la acción masiva: `skipped` lista los productos que no se tocaron y por qué. */
export type ProductBulkResult = Schemas['BulkProductResult']

/** `ProductOptionsResponse` (`GET /marketplace/product-options`, público). */
export type ProductOptions = Schemas['ProductOptionsResponse']

/** `StoreManufacturerResponse`: fabricante aprobado o pendiente de revisión propio del almacén. */
export type StoreManufacturer = Schemas['StoreManufacturerResponse']

/** `ManufacturerSearchResult`: coincidencia aproximada, `similarity` entre 0 y 1. */
export type ManufacturerMatch = Schemas['ManufacturerSearchResult']

/** `StoreManufacturerRequest`. `confirmNew`: `true` cuando el usuario confirma que no es ninguno de los parecidos. */
export type ManufacturerCreateInput = NoNull<Schemas['StoreManufacturerRequest']>

/**
 * Parte `data` de `POST /stores/{id}/products` (multipart). Exactamente uno de `manufacturerId` /
 * `newManufacturerName`. Las imágenes viajan aparte (`images`, orden = orden de galería). `branchId` + `quantity`
 * para el alta en una sucursal; para varias, `listings` (uno u otro). Con `universal: true` no se envían reglas
 * (400 `VALIDATION_ERROR` si llegan). `mainImageIndex`: posición en `images` de la imagen principal. El cliente
 * siempre envía `price`, `universal`, `vehicleRules` y `publish` (`publish`: crear y publicar en la misma petición).
 */
export type ProductCreateInput = Omit<
  NoNull<Schemas['ProductCreateRequest']>,
  'price' | 'universal' | 'vehicleRules' | 'publish' | 'listings'
> & {
  listings?: ProductListingInput[]
  price: number
  universal: boolean
  vehicleRules: VehicleRuleInput[]
  publish: boolean
}

/**
 * Parte `data` de `PATCH …/products/{productId}` (multipart): solo los campos presentes cambian. `universal: true`
 * vacía las reglas del servidor; `vehicleRules` reemplaza el conjunto completo. `imageOrder`: ids existentes y
 * `new:<i>` (índice en `newImages`), en el orden final de la galería; `mainImage`: id existente o `new:<i>`.
 */
export type ProductUpdateInput = Omit<NoNull<Schemas['ProductUpdateRequest']>, 'vehicleRules'> & {
  vehicleRules?: VehicleRuleInput[]
}
