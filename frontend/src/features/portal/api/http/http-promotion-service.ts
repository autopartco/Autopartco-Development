import type { Promotion, PromotionResults } from '../promotion-types'
import type { PromotionService } from '../promotion-service'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

const base = (storeId: string, suffix = '') => storePath(storeId, `/promotions${suffix}`)
const enc = encodeURIComponent

export function createHttpPromotionService(): PromotionService {
  return {
    list: (storeId) => authRequest<Promotion[]>(base(storeId)),
    create: (storeId, input) => authRequest<Promotion>(base(storeId), { method: 'POST', body: input }),
    update: (storeId, promotionId, input) => authRequest<Promotion>(base(storeId, `/${enc(promotionId)}`), { method: 'PUT', body: input }),
    remove: (storeId, promotionId) => authRequest<void>(base(storeId, `/${enc(promotionId)}`), { method: 'DELETE' }),
    results: (storeId, promotionId) => authRequest<PromotionResults>(base(storeId, `/${enc(promotionId)}/results`)),
  }
}
