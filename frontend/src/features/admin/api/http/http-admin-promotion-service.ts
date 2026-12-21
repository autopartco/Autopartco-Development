import type { PromotionService } from '@/features/portal/api/promotion-service'
import type { Promotion, PromotionResults } from '@/features/portal/api/promotion-types'
import { authRequest } from '@/lib/auth-request'

const BASE = '/admin/promotions'
const enc = encodeURIComponent

/** `PlatformPromotionController`. Un 401 limpia la sesión (igual que el portal); un 403 se muestra como «sin acceso». */
export function createHttpAdminPromotionService(): PromotionService {
  return {
    list: () => authRequest<Promotion[]>(BASE),
    create: (_storeId, input) => authRequest<Promotion>(BASE, { method: 'POST', body: input }),
    update: (_storeId, promotionId, input) => authRequest<Promotion>(`${BASE}/${enc(promotionId)}`, { method: 'PUT', body: input }),
    remove: (_storeId, promotionId) => authRequest<void>(`${BASE}/${enc(promotionId)}`, { method: 'DELETE' }),
    results: (_storeId, promotionId) => authRequest<PromotionResults>(`${BASE}/${enc(promotionId)}/results`),
  }
}
