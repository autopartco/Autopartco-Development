import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/** `GET /marketplace/me/benefits` (autenticado): promociones dirigidas al segmento del comprador. */

export type BenefitAudience = 'ALL' | 'PLATFORM_FREQUENT' | 'STORE_FREQUENT' | 'STORE_AT_RISK' | 'STORE_NEW' | 'STORE_DORMANT'

/** `storeId` y `storeName` son `null` en promociones de plataforma. */
export type Benefit = Schemas['BuyerBenefit']

export interface BenefitsService {
  list(): Promise<Benefit[]>
}
