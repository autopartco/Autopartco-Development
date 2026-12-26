import { apiAssetUrl } from '@/lib/api'
import type { PublicBranchDto, StorePublicProfileDto, StoreSearchResponseDto } from '../dto'
import type { MarketplaceService, ServiceCategory, StoreProfile } from '../types'
import type { HttpContext } from './context'
import { BUSINESS_TYPES, PATHS } from './paths'
import { toBranch, toStoreSearchItem } from './store-mappers'

export function createStoresApi(ctx: HttpContext): Pick<MarketplaceService, 'getStoreProfile' | 'listStoreBranches' | 'searchStores'> {
  const { get, assetUrl } = ctx

  return {
    async getStoreProfile(storeId): Promise<StoreProfile> {
      const dto = await get<StorePublicProfileDto>(PATHS.store(storeId))
      const contact = Object.fromEntries(Object.entries(dto.contact ?? {}).filter(([, value]) => Boolean(value)))
      return {
        id: dto.id,
        name: dto.name,
        description: dto.description ?? undefined,
        logoUrl: dto.logoUrl ? assetUrl(dto.logoUrl) : undefined,
        bannerUrl: dto.bannerUrl ? assetUrl(dto.bannerUrl) : undefined,
        cities: dto.cities ?? [],
        branchCount: dto.branchCount,
        memberSince: dto.memberSince ?? undefined,
        ratingAverage: dto.rating.average ?? undefined,
        ratingCount: dto.rating.count,
        publishedProducts: dto.publishedProducts,
        contact,
        tagline: dto.tagline ?? undefined,
        verified: dto.verified ?? false,
        whatsappEnabled: dto.whatsappEnabled ?? false,
        whatsappMessage: dto.whatsappMessage ?? undefined,
        businessType: BUSINESS_TYPES.find((type) => type === dto.businessType) ?? 'PARTS',
        services: (dto.services ?? []).map((service) => ({
          id: service.id,
          category: service.category as ServiceCategory,
          name: service.name,
          description: service.description ?? undefined,
          priceFrom: service.priceFrom ?? undefined,
          basePriceFrom: service.basePriceFrom ?? undefined,
          promotion: service.promotion
            ? { id: service.promotion.id, label: service.promotion.label, endsAt: service.promotion.endsAt ?? undefined }
            : undefined,
          durationMinutes: service.durationMinutes ?? undefined,
          imageUrl: apiAssetUrl(service.imageUrl) ?? undefined,
          bookingEnabled: service.bookingEnabled ?? false,
          branchIds: service.branchIds ?? [],
        })),
        featuredProductIds: dto.featuredProductIds ?? [],
      }
    },

    async listStoreBranches(storeId) {
      const branches = await get<PublicBranchDto[]>(PATHS.storeBranches(storeId))
      return branches.map(toBranch)
    },

    async searchStores(query, signal) {
      const params = new URLSearchParams()
      const text = query.q.trim()
      if (text) params.set('q', text)
      if (query.cityCode) params.set('cityCode', query.cityCode)
      params.set('page', String(Math.max(0, query.page - 1)))
      params.set('size', String(query.pageSize))
      const dto = await get<StoreSearchResponseDto>(`${PATHS.storeSearch}?${params}`, {}, undefined, signal)
      return {
        items: dto.items.map(toStoreSearchItem),
        total: dto.total,
        page: dto.page + 1,
        pageSize: dto.size,
        totalPages: Math.max(1, Math.ceil(dto.total / dto.size)),
      }
    },
  }
}
