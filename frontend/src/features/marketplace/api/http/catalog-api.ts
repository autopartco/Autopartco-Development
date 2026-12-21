import type {
  CategoryOptionDto,
  ProductOptionsResponseDto,
  ProductResponseDto,
  StoreResponseDto,
  VehicleNameOptionDto,
  VehicleVersionOptionDto,
} from '../dto'
import type { FilterOptions, MarketplaceService } from '../types'
import type { HttpContext } from './context'
import { PATHS } from './paths'
import { toCategory, toProduct, type FrequentlyBoughtDto } from './product-mappers'

export function createCatalogApi(ctx: HttpContext): Pick<MarketplaceService, 'getProduct' | 'getRelatedProducts' | 'getFrequentlyBought' | 'getFilterOptions' | 'listVehicleMakes' | 'listVehicleModels' | 'listVehicleVersions' | 'getCategories' | 'listStores'> {
  const { get, lookups, toStore } = ctx

  return {
    async getProduct(id) {
      const [dto, maps] = await Promise.all([get<ProductResponseDto>(PATHS.product(id)), lookups()])
      return toProduct(dto, maps)
    },

    async getRelatedProducts() {
      // TODO(api): falta un endpoint de relacionados (p. ej. GET /marketplace/products/{id}/related?limit=).
      return []
    },

    async getFrequentlyBought(productId) {
      const items = await get<FrequentlyBoughtDto[]>(PATHS.frequentlyBought(productId))
      return items.map((item) => ({
        productId: item.productId,
        name: item.name,
        price: item.price,
        image: item.image ?? undefined,
        reason: item.reason,
      }))
    },

    async getFilterOptions(): Promise<FilterOptions> {
      const options = await get<ProductOptionsResponseDto>(PATHS.options)
      return {
        categories: options.categories.map(toCategory),
        brands: options.manufacturers,
        // TODO(api): falta el rango de precios publicados.
      }
    },

    async listVehicleMakes() {
      return get<VehicleNameOptionDto[]>(PATHS.vehicleMakes)
    },

    async listVehicleModels(makeId) {
      return get<VehicleNameOptionDto[]>(PATHS.vehicleModels(makeId))
    },

    async listVehicleVersions(modelId) {
      const versions = await get<VehicleVersionOptionDto[]>(PATHS.vehicleVersions(modelId))
      return versions.map((version) => ({ id: version.id, name: version.label }))
    },

    async getCategories() {
      const categories = await get<CategoryOptionDto[]>(PATHS.categories)
      return categories.map(toCategory)
    },

    async listStores() {
      const stores = await get<StoreResponseDto[]>(PATHS.stores)
      return stores.map(toStore)
    },
  }
}
