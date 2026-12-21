import { apiAssetUrl } from '@/lib/api'
import type { PortalService } from '../portal-service'
import type { BusinessTypeImpact, MyStore, StorePermission, StoreProfile } from '../types'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

/** El backend envía logo y banner como rutas de la API: aquí se vuelven URLs cargables (API en otro dominio). */
function withAssets(profile: StoreProfile): StoreProfile {
  return { ...profile, logoUrl: apiAssetUrl(profile.logoUrl), bannerUrl: apiAssetUrl(profile.bannerUrl) }
}

/** `storesuite/store/MeStoreController` y `StoreProfileController`. */
export function createHttpPortalService(): PortalService {
  return {
    myStores: async () => (await authRequest<MyStore[]>('/me/stores')).map((store) => ({ ...store, logoUrl: apiAssetUrl(store.logoUrl) })),
    permissions: (storeId) => authRequest<StorePermission[]>(storePath(storeId, '/my-permissions')),
    profile: async (storeId) => withAssets(await authRequest<StoreProfile>(storePath(storeId, '/profile'))),
    async updateProfile(storeId, input) {
      await authRequest(storePath(storeId), { method: 'PATCH', body: input })
    },
    async uploadBrand(storeId, asset, file) {
      const body = new FormData()
      body.append('file', file)
      return withAssets(await authRequest<StoreProfile>(storePath(storeId, `/brand/${asset}`), { method: 'POST', body }))
    },
    async removeBrand(storeId, asset) {
      await authRequest(storePath(storeId, `/brand/${asset}`), { method: 'DELETE' })
    },
    businessTypeImpact: (storeId, to) => authRequest<BusinessTypeImpact>(storePath(storeId, `/business-type/impact?to=${encodeURIComponent(to)}`)),
    async changeBusinessType(storeId, businessType) {
      await authRequest(storePath(storeId, '/business-type'), { method: 'PUT', body: { businessType } })
    },
  }
}
