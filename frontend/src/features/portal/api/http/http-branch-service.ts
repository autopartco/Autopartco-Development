import type { BranchService } from '../branch-service'
import type { Branch } from '../types'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

/** `storesuite/branches/BranchController`. */
export function createHttpBranchService(): BranchService {
  return {
    list: (storeId) => authRequest<Branch[]>(storePath(storeId, '/branches')),
    create: (storeId, input) => authRequest<Branch>(storePath(storeId, '/branches'), { method: 'POST', body: input }),
    update: (storeId, branchId, input) =>
      authRequest<Branch>(storePath(storeId, `/branches/${encodeURIComponent(branchId)}`), {
        method: 'PATCH',
        body: input,
      }),
    async deactivate(storeId, branchId) {
      await authRequest(storePath(storeId, `/branches/${encodeURIComponent(branchId)}`), { method: 'DELETE' })
    },
  }
}
