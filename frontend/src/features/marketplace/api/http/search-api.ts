import { apiAssetUrl } from '@/lib/api'
import { getAnonymousSessionId } from '@/lib/anonymous-session'
import type { AdsResponseDto, HomeResponseDto, ProductResponseDto, SearchItemDto, SearchResponseDto, SuggestResponseDto } from '../dto'
import { toHomeServices, toServicesStrip } from '@/features/services/api/mapping'
import { isServiceCategory, toServiceCategory } from '@/features/services/lib/categories'
import type { MarketplaceService, SearchSuggestions, SuggestionKind } from '../types'
import type { HttpContext } from './context'
import { PATHS } from './paths'
import { toProduct, toSearchItem, vehicleQuery } from './product-mappers'
import { toStoresStrip } from './store-mappers'

export function createSearchApi(ctx: HttpContext): Pick<MarketplaceService, 'searchProducts' | 'search' | 'suggest' | 'getHome' | 'listAds'> {
  const { get, lookups } = ctx

  return {
    async searchProducts(query) {
      // La petición lleva vehículo, texto (q) y categoría (categoryId) para que el servidor registre la búsqueda;
      // la paginación la hace el servidor (page desde 0, size; total en X-Total-Count).
      // TODO(api): marcas, tienda, precio, existencias y orden aún no se envían al servidor.
      const maps = await lookups()
      const params = new URLSearchParams(vehicleQuery(query).slice(1))
      const text = query.q.trim()
      if (text) params.set('q', text)
      const category = query.category ? [...maps.categories.values()].find((item) => item.slug === query.category) : undefined
      if (category) params.set('categoryId', category.id)
      if (query.store) params.set('storeId', query.store)
      if (query.store && query.branch) params.set('branchId', query.branch)
      params.set('page', String(Math.max(0, query.page - 1)))
      params.set('size', String(query.pageSize))
      const qs = params.toString()
      let total: number | undefined
      const listings = await get<ProductResponseDto[]>(`${PATHS.products}?${qs}`, { 'X-Session-Id': getAnonymousSessionId() }, (headers) => {
        const header = Number(headers.get('X-Total-Count'))
        if (Number.isFinite(header) && headers.has('X-Total-Count')) total = header
      })
      const items = listings.map((dto) => toProduct(dto, maps))
      const count = total ?? items.length
      return { items, total: count, page: query.page, pageSize: query.pageSize, totalPages: Math.max(1, Math.ceil(count / query.pageSize)) }
    },

    async search(query, signal) {
      const maps = await lookups()
      const params = new URLSearchParams(vehicleQuery(query).slice(1))
      const text = query.q.trim()
      if (text) params.set('q', text)
      if (query.category) {
        const bySlug = [...maps.categories.values()].find((item) => item.slug === query.category)
        params.set('categoryId', bySlug?.id ?? query.category)
      }
      for (const id of query.manufacturers) params.append('manufacturerId', id)
      if (query.store) params.set('storeId', query.store)
      if (query.year !== undefined) params.set('year', String(query.year))
      if (query.minPrice !== undefined) params.set('priceMin', String(query.minPrice))
      if (query.maxPrice !== undefined) params.set('priceMax', String(query.maxPrice))
      if (query.inStock) params.set('inStock', 'true')
      if (query.onSale) params.set('onSale', 'true')
      if (query.cityCode) params.set('cityCode', query.cityCode)
      if (query.lat !== undefined && query.lng !== undefined) {
        params.set('lat', String(query.lat))
        params.set('lng', String(query.lng))
        if (query.radiusKm !== undefined) params.set('radiusKm', String(query.radiusKm))
      }
      if (query.minRating !== undefined) params.set('minRating', String(query.minRating))
      if (query.minProductRating !== undefined) params.set('minProductRating', String(query.minProductRating))
      if (query.universal) params.set('universal', 'true')
      params.set('sort', query.sort)
      params.set('page', String(Math.max(0, query.page - 1)))
      params.set('size', String(query.pageSize))
      // Las facetas se piden siempre: los conteos acompañan a cada cambio de filtro.
      params.set('facets', 'true')
      if (!query.interpret) params.set('interpret', 'false')
      const dto = await get<SearchResponseDto>(`${PATHS.search}?${params}`, { 'X-Session-Id': getAnonymousSessionId() }, undefined, signal)
      const toItem = (item: SearchItemDto) => toSearchItem(item, maps)
      const { interpreted, facets } = dto
      return {
        items: dto.items.map(toItem),
        sponsored: (dto.sponsored ?? []).map(toItem),
        total: dto.total,
        page: dto.page + 1,
        pageSize: dto.size,
        totalPages: Math.max(1, Math.ceil(dto.total / dto.size)),
        fuzzy: dto.fuzzy,
        interpreted: interpreted
          ? {
              text: interpreted.text,
              makeId: interpreted.makeId ?? undefined,
              makeName: interpreted.makeName ?? undefined,
              modelId: interpreted.modelId ?? undefined,
              modelName: interpreted.modelName ?? undefined,
              year: interpreted.year ?? undefined,
              cityCode: interpreted.cityCode ?? undefined,
              cityName: interpreted.cityName ?? undefined,
              reference: interpreted.reference ?? undefined,
              serviceCategory: isServiceCategory(interpreted.serviceCategory) ? interpreted.serviceCategory : undefined,
            }
          : undefined,
        services: dto.services ? toServicesStrip(dto.services) : undefined,
        suggestedTab: dto.suggestedTab === 'services' ? 'services' : undefined,
        stores: dto.stores && dto.stores.items.length > 0 ? toStoresStrip(dto.stores) : undefined,
        facets: facets
          ? {
              categories: facets.categories,
              manufacturers: facets.manufacturers,
              cities: facets.cities,
              price:
                facets.price && facets.price.min !== null && facets.price.max !== null
                  ? { min: facets.price.min, max: facets.price.max }
                  : undefined,
              inStock: facets.inStock,
              onSale: facets.onSale,
            }
          : undefined,
      }
    },

    async suggest(text, near, signal): Promise<SearchSuggestions> {
      const params = new URLSearchParams({ q: text.trim() })
      if (near) {
        params.set('lat', String(near.lat))
        params.set('lng', String(near.lng))
      }
      const [dto, maps] = await Promise.all([get<SuggestResponseDto>(`${PATHS.suggest}?${params}`, {}, undefined, signal), lookups()])
      return {
        suggestions: dto.suggestions.map((item) => ({ term: item.term, kind: item.kind as SuggestionKind })),
        products: dto.products.map((item) => toProduct(item, maps)),
        services: (dto.services ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          category: toServiceCategory(item.category),
          storeName: item.storeName,
        })),
        serviceCategories: (dto.serviceCategories ?? []).filter(isServiceCategory),
        stores: (dto.stores ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          logoUrl: apiAssetUrl(item.logoUrl) ?? undefined,
          city: item.city ?? undefined,
        })),
      }
    },

    async getHome(query, signal) {
      const params = new URLSearchParams()
      if (query.lat !== undefined && query.lng !== undefined) {
        params.set('lat', String(query.lat))
        params.set('lng', String(query.lng))
      }
      if (query.cityCode) params.set('cityCode', query.cityCode)
      const qs = params.toString()
      const [dto, maps] = await Promise.all([
        get<HomeResponseDto>(`${PATHS.home}${qs ? `?${qs}` : ''}`, { 'X-Session-Id': getAnonymousSessionId() }, undefined, signal),
        lookups(),
      ])
      return {
        stats: dto.stats,
        popularSearches: dto.popularSearches ?? [],
        categories: dto.categories ?? [],
        nearby: (dto.nearby ?? []).map((item) => toSearchItem(item, maps)),
        featured: (dto.featured ?? []).map((item) => toSearchItem(item, maps)),
        services: dto.services ? toHomeServices(dto.services) : undefined,
      }
    },

    async listAds(query, signal) {
      const params = new URLSearchParams({ placement: query.placement })
      if (query.placement === 'CATEGORY_TOP') params.set('categoryId', query.categoryId)
      else params.set('productId', query.productId)
      const [dto, maps] = await Promise.all([
        get<AdsResponseDto>(`${PATHS.ads}?${params}`, { 'X-Session-Id': getAnonymousSessionId() }, undefined, signal),
        lookups(),
      ])
      return (dto.items ?? []).map((item) => toSearchItem(item, maps))
    },
  }
}
