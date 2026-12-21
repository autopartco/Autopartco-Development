import type { AlertPreference, AlertSummary, StoreAlert } from '../alert-types'
import type { AlertService } from '../alert-service'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

export function createHttpAlertService(): AlertService {
  return {
    list: (storeId, status) => authRequest<StoreAlert[]>(storePath(storeId, `/alerts?status=${status}`)),
    summary: (storeId) => authRequest<AlertSummary>(storePath(storeId, '/alerts/summary')),
    update: (storeId, alertId, patch) =>
      authRequest<StoreAlert>(storePath(storeId, `/alerts/${encodeURIComponent(alertId)}`), { method: 'PATCH', body: patch }),
    preferences: (storeId) => authRequest<AlertPreference[]>(storePath(storeId, '/alert-preferences')),
    savePreferences: (storeId, preferences) =>
      authRequest<AlertPreference[]>(storePath(storeId, '/alert-preferences'), { method: 'PUT', body: preferences }),
  }
}
