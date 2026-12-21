import type { DashboardService } from '../dashboard-service'
import type { Dashboard } from '../types'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

/** `storesuite/dashboard/DashboardController`. */
export function createHttpDashboardService(): DashboardService {
  return {
    dashboard: (storeId, branchId) =>
      authRequest<Dashboard>(storePath(storeId, branchId ? `/dashboard?branchId=${encodeURIComponent(branchId)}` : '/dashboard')),
  }
}
