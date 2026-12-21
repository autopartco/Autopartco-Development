import type { ServiceCategoryItemDto, ServiceDetailDto, ServiceSearchResponseDto } from '@/features/services/api/dto'
import { toServiceCategoryCount, toServiceDetail, toServiceSearchResult } from '@/features/services/api/mapping'
import type { MarketplaceService } from '../types'
import type { HttpContext } from './context'
import { PATHS } from './paths'
import { toBranch } from './store-mappers'

export function createServicesApi(ctx: HttpContext): Pick<MarketplaceService, 'searchServices' | 'listServiceCategories' | 'getService'> {
  const { get } = ctx

  return {
    async searchServices(query, signal) {
      const params = new URLSearchParams()
      const text = query.q.trim()
      if (text) params.set('q', text)
      if (query.category) params.set('category', query.category)
      if (query.cityCode) params.set('cityCode', query.cityCode)
      if (query.lat !== undefined && query.lng !== undefined) {
        params.set('lat', String(query.lat))
        params.set('lng', String(query.lng))
      }
      // Sin lat/lng, el servidor usa la cookie `ap_area` si el orden o el radio piden cercanía.
      if (query.radiusKm !== undefined) params.set('radiusKm', String(query.radiusKm))
      if (query.store) params.set('storeId', query.store)
      if (query.priceMax !== undefined) params.set('priceMax', String(query.priceMax))
      if (query.onSale) params.set('onSale', 'true')
      if (query.bookable) params.set('bookable', 'true')
      if (query.openNow) params.set('openNow', 'true')
      params.set('sort', query.sort)
      params.set('page', String(Math.max(0, query.page - 1)))
      params.set('size', String(query.pageSize))
      params.set('facets', 'true')
      return toServiceSearchResult(await get<ServiceSearchResponseDto>(`${PATHS.serviceSearch}?${params}`, {}, undefined, signal))
    },

    async listServiceCategories(cityCode, signal) {
      const qs = cityCode ? `?${new URLSearchParams({ cityCode })}` : ''
      const items = await get<ServiceCategoryItemDto[]>(`${PATHS.serviceCategories}${qs}`, {}, undefined, signal)
      return items.map(toServiceCategoryCount)
    },

    async getService(id, near, signal) {
      const qs = near ? `?${new URLSearchParams({ lat: String(near.lat), lng: String(near.lng) })}` : ''
      return toServiceDetail(await get<ServiceDetailDto>(`${PATHS.service(id)}${qs}`, {}, undefined, signal), toBranch)
    },
  }
}
