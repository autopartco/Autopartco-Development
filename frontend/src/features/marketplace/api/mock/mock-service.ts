import {
  MarketplaceError,
  type Category,
  type FrequentlyBoughtReason,
  type MarketplaceService,
  type Product,
  type ProductQuery,
  type StoreProfile,
  type StoreSummary,
} from '../types'
import { mockReviewPage, mockReviewSummary } from './mock-reviews'
import { MOCK_CATEGORIES, MOCK_PRODUCTS, MOCK_STORES, MOCK_VEHICLE_CATALOG } from './mock-data'
import { assertVehicleFilter, countBy, filterOptions, normalize, search, simulateNetwork } from './mock-engine'

export function createMockMarketplaceService(): MarketplaceService {
  return {
    capabilities: {
      textSearch: true,
      sorting: true,
      pagination: true,
      filters: new Set(['category', 'brand', 'vehicle', 'price', 'availability', 'recommendedStore', 'store']),
    },

    async searchProducts(query) {
      await simulateNetwork()
      assertVehicleFilter(query)
      return search(query)
    },

    async search(query) {
      await simulateNetwork()
      assertVehicleFilter(query)
      const category = query.category ? MOCK_CATEGORIES.find((item) => item.slug === query.category || item.id === query.category) : undefined
      const base: ProductQuery = {
        q: query.q,
        category: category?.slug,
        brands: query.manufacturers,
        store: query.store,
        makeId: query.makeId,
        modelId: query.modelId,
        versionId: query.versionId,
        minPrice: query.minPrice,
        maxPrice: query.maxPrice,
        inStockOnly: query.inStock,
        recommendedOnly: false,
        sort: query.sort === 'price_asc' || query.sort === 'price_desc' ? query.sort : 'relevance',
        page: query.page,
        pageSize: query.pageSize,
      }
      const page = search(base)
      return {
        items: page.items,
        sponsored: [],
        total: page.total,
        page: page.page,
        pageSize: page.pageSize,
        totalPages: page.totalPages,
        // Los datos simulados no calculan facetas: la pantalla usa las opciones del catálogo, sin conteos.
        fuzzy: false,
      }
    },

    async suggest(text) {
      await simulateNetwork()
      const needle = normalize(text.trim())
      if (needle.length < 2) return { suggestions: [], products: [], services: [], serviceCategories: [], stores: [] }
      return {
        services: [],
        serviceCategories: [],
        stores: [],
        suggestions: MOCK_CATEGORIES.filter((item) => normalize(item.name).includes(needle)).map((item) => ({
          term: item.name.toLowerCase(),
          kind: 'CATEGORY' as const,
        })),
        products: MOCK_PRODUCTS.filter((item) => normalize(item.name).includes(needle)).slice(0, 3),
      }
    },

    // Derivado de los datos simulados: sin anuncios y con relleno orgánico.
    async getHome() {
      await simulateNetwork()
      const counts = countBy((product) => product.category?.id)
      const cities = new Set(MOCK_STORES.map((store) => store.city).filter(Boolean))
      return {
        stats: { stores: MOCK_STORES.length, cities: cities.size, products: MOCK_PRODUCTS.length },
        popularSearches: [],
        categories: MOCK_CATEGORIES.map((category) => ({
          id: category.id,
          code: category.slug.toUpperCase(),
          productCount: counts.get(category.id) ?? 0,
        })),
        nearby: [],
        featured: MOCK_PRODUCTS.slice(0, 8),
      }
    },

    async listAds() {
      await simulateNetwork()
      return []
    },

    async listVehicleMakes() {
      await simulateNetwork()
      return MOCK_VEHICLE_CATALOG.map(({ id, name }) => ({ id, name })).toSorted((a, b) => a.name.localeCompare(b.name, 'es'))
    },

    async listVehicleModels(makeId) {
      await simulateNetwork()
      const make = MOCK_VEHICLE_CATALOG.find((item) => item.id === makeId)
      if (!make) throw new MarketplaceError('No encontramos esa marca.', { status: 404, code: 'VEHICLE_MAKE_NOT_FOUND' })
      return make.models.map(({ id, name }) => ({ id, name })).toSorted((a, b) => a.name.localeCompare(b.name, 'es'))
    },

    async listVehicleVersions(modelId) {
      await simulateNetwork()
      const model = MOCK_VEHICLE_CATALOG.flatMap((make) => make.models).find((item) => item.id === modelId)
      if (!model) throw new MarketplaceError('No encontramos ese modelo.', { status: 404, code: 'VEHICLE_MODEL_NOT_FOUND' })
      return model.versions.map(({ id, label }) => ({ id, name: label }))
    },

    async getProduct(id) {
      await simulateNetwork()
      const product = MOCK_PRODUCTS.find((item) => item.id === id)
      if (!product) throw new MarketplaceError('No se encontró el repuesto.', { status: 404, code: 'PRODUCT_NOT_FOUND' })
      return product
    },

    async getRelatedProducts(product, limit) {
      await simulateNetwork()
      return MOCK_PRODUCTS.filter(
        (item) => item.id !== product.id && item.category?.id === product.category?.id,
      ).slice(0, limit)
    },

    async getFrequentlyBought(productId) {
      await simulateNetwork()
      const product = MOCK_PRODUCTS.find((item) => item.id === productId)
      if (!product) return []
      const sameVehicle = (item: Product) =>
        !item.universal && !product.universal && item.vehicleRules.some((rule) => product.vehicleRules.some((other) => other.makeId === rule.makeId && other.modelId === rule.modelId))
      const candidates = MOCK_PRODUCTS.filter((item) => item.id !== product.id && item.branchId && item.availability?.status !== 'out_of_stock')
      // Un producto de la misma tienda hace de «comprado junto por otros clientes»; luego, mismo vehículo y misma categoría.
      const ordered = candidates.find((item) => item.store?.id === product.store?.id)
      const picked: { item: Product; reason: FrequentlyBoughtReason }[] = []
      if (ordered) picked.push({ item: ordered, reason: 'ORDERS' })
      const taken = () => new Set(picked.map((entry) => entry.item.id))
      for (const item of candidates.filter(sameVehicle)) if (picked.length < 4 && !taken().has(item.id)) picked.push({ item, reason: 'COMPATIBILITY' })
      for (const item of candidates.filter((other) => other.category?.id === product.category?.id)) {
        if (picked.length < 6 && !taken().has(item.id)) picked.push({ item, reason: 'CATEGORY' })
      }
      return picked.map(({ item, reason }) => ({
        productId: item.id,
        name: item.name,
        price: item.price,
        image: item.images[0]?.cardUrl,
        reason,
      }))
    },

    async getFilterOptions() {
      await simulateNetwork()
      return filterOptions()
    },

    async getCategories(): Promise<Category[]> {
      await simulateNetwork()
      const counts = countBy((product) => product.category?.id)
      return MOCK_CATEGORIES.map((category) => ({ ...category, productCount: counts.get(category.id) ?? 0 }))
    },

    async listStores(): Promise<StoreSummary[]> {
      await simulateNetwork()
      const counts = countBy((product) => product.store?.id)
      return MOCK_STORES.map((store) => ({ ...store, productCount: counts.get(store.id) ?? 0 }))
    },

    // Datos simulados: sin reseñas ni contacto, para no inventar datos comerciales.
    async getStoreProfile(storeId): Promise<StoreProfile> {
      await simulateNetwork()
      const store = MOCK_STORES.find((item) => item.id === storeId)
      if (!store) throw new MarketplaceError('No se encontró el almacén.', { status: 404, code: 'STORE_NOT_FOUND' })
      const counts = countBy((product) => product.store?.id)
      return {
        id: store.id,
        name: store.name,
        logoUrl: store.logoUrl,
        cities: store.city ? [store.city] : [],
        branchCount: 1,
        ratingCount: 0,
        publishedProducts: counts.get(store.id) ?? 0,
        contact: {},
        verified: false,
        whatsappEnabled: false,
        businessType: 'PARTS',
        services: [],
        featuredProductIds: [],
      }
    },

    async listStoreBranches() {
      await simulateNetwork()
      return []
    },

    // Los datos simulados no incluyen servicios: no se inventan talleres ni precios.
    async searchServices(query) {
      await simulateNetwork()
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize, totalPages: 1 }
    },

    // Los datos simulados no publican almacenes buscables: lista vacía.
    async searchStores(query) {
      await simulateNetwork()
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize, totalPages: 1 }
    },

    async listServiceCategories() {
      await simulateNetwork()
      return []
    },

    async getService() {
      await simulateNetwork()
      throw new MarketplaceError('No se encontró el servicio.', { status: 404, code: 'SERVICE_NOT_FOUND' })
    },

    async getReviewSummary(target) {
      await simulateNetwork()
      return mockReviewSummary(target.type, target.id)
    },

    async listReviews(target, query) {
      await simulateNetwork()
      return mockReviewPage(target.type, target.id, query)
    },

    async getProductReviewEligibility() {
      return { eligibleOrderIds: [] }
    },

    async getReviewEligibility() {
      return { eligibleOrderIds: [] }
    },
  }
}
