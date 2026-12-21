import type { StoreSettings, StoreSettingsService } from '../store-settings-service'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

export function createHttpStoreSettingsService(): StoreSettingsService {
  return {
    get: (storeId) => authRequest<StoreSettings>(storePath(storeId, '/settings')),
    patch: (storeId, patch) => authRequest<StoreSettings>(storePath(storeId, '/settings'), { method: 'PATCH', body: patch }),
  }
}
