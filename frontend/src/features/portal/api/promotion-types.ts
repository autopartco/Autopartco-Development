import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Promociones (fase 2). Contratos de `/stores/{id}/promotions` (permisos `PROMOTION_*` y capability `PROMOTIONS`)
 * y de `/admin/promotions`. El servidor decide qué promoción aplica a cada comprador y calcula los resultados.
 */

export type PromotionAudience = 'ALL' | 'PLATFORM_FREQUENT' | 'STORE_FREQUENT' | 'STORE_AT_RISK' | 'STORE_NEW' | 'STORE_DORMANT'
export type PromotionScope = 'STORE' | 'PLATFORM'
export type PromotionTargetType = 'ALL' | 'STORE' | 'PRODUCT' | 'CATEGORY' | 'MANUFACTURER' | 'ATTRIBUTE' | 'SERVICE' | 'SERVICE_CATEGORY'
export type PromotionDiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT'
export type PromotionAttributeOperator = 'EQUALS' | 'CONTAINS'

/**
 * `PromotionResponse`. `targetKey`: categoría de servicio (`SERVICE_CATEGORY`), sin `targetId`. Fechas ISO 8601 con
 * zona. `currentlyActive`: vigente ahora según el servidor (habilitada y dentro de sus fechas).
 */
export type Promotion = Schemas['PromotionResponse']

/**
 * `PromotionUpsertRequest`. `audience` sin valor equivale a `ALL`; `targetKey` solo con `SERVICE_CATEGORY`.
 * El cliente siempre envía `enabled` y `audience`.
 */
export type PromotionInput = Omit<Schemas['PromotionUpsertRequest'], 'enabled' | 'audience'> & {
  enabled: boolean
  audience: PromotionAudience
}

export type PromotionResultStatus = 'RUNNING' | 'FINISHED' | 'INSUFFICIENT_DATA'

/** `PromotionResult`. Las conversiones y `lift` son fracciones (0,25 = 25 %) o `null` sin datos suficientes. */
export type PromotionResults = Omit<Schemas['PromotionResult'], 'status'> & { status: PromotionResultStatus }
