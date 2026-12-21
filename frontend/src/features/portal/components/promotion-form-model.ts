import type { FieldErrors } from '@/lib/use-draft-form'
import type { Promotion, PromotionAttributeOperator, PromotionAudience, PromotionDiscountType, PromotionInput, PromotionTargetType } from '../api/promotion-types'
import { parseAmount } from '../lib/forms'
import type { PromotionConfig } from '../lib/promotion-config'
import { fromLocalInput, toLocalInput } from '../lib/promotions'

export const FIELDS = ['name', 'audience', 'targetType', 'targetId', 'targetKey', 'attributeKey', 'attributeValue', 'discountValue', 'startsAt', 'endsAt'] as const
export const fieldId = (field: string) => `promocion-${field}`

export interface Values {
  name: string
  audience: PromotionAudience
  targetType: PromotionTargetType
  targetId: string
  targetKey: string
  attributeKey: string
  attributeValue: string
  attributeOperator: PromotionAttributeOperator
  discountType: PromotionDiscountType
  discountValue: string
  startsAt: string
  endsAt: string
  enabled: boolean
}

export const NEEDS_ID: PromotionTargetType[] = ['PRODUCT', 'CATEGORY', 'MANUFACTURER', 'SERVICE']
/** Promociones de servicios: la audiencia queda fija en «Todos» (el servidor rechaza otra). */
export const isServiceTarget = (type: PromotionTargetType) => type === 'SERVICE' || type === 'SERVICE_CATEGORY'

export function valuesOf(promotion: Promotion | undefined, config: PromotionConfig, audience: PromotionAudience | undefined): Values {
  if (promotion) {
    return {
      name: promotion.name,
      audience: promotion.audience,
      targetType: promotion.targetType,
      targetId: promotion.targetId ?? '',
      targetKey: promotion.targetKey ?? '',
      attributeKey: promotion.attributeKey ?? '',
      attributeValue: promotion.attributeValue ?? '',
      attributeOperator: promotion.attributeOperator ?? 'EQUALS',
      discountType: promotion.discountType,
      discountValue: String(promotion.discountValue).replace('.', ','),
      startsAt: toLocalInput(promotion.startsAt),
      endsAt: toLocalInput(promotion.endsAt),
      enabled: promotion.enabled,
    }
  }
  const start = new Date()
  start.setSeconds(0, 0)
  const end = new Date(start.getTime() + 30 * 86_400_000)
  return {
    name: '',
    audience: audience && config.audiences.includes(audience) ? audience : 'ALL',
    targetType: config.targetTypes[0] ?? 'STORE',
    targetId: '',
    targetKey: '',
    attributeKey: '',
    attributeValue: '',
    attributeOperator: 'EQUALS',
    discountType: 'PERCENTAGE',
    discountValue: '',
    startsAt: toLocalInput(start.toISOString()),
    endsAt: toLocalInput(end.toISOString()),
    enabled: true,
  }
}

export function makeValidate(config: PromotionConfig) {
  return (values: Values): FieldErrors => {
    const errors: FieldErrors = {}
    if (!values.name.trim()) errors.name = 'Ponle un nombre a la promoción.'
    else if (values.name.trim().length > 120) errors.name = 'El nombre no puede superar 120 caracteres.'
    if (values.audience === 'PLATFORM_FREQUENT' && !config.platformAudienceAllowed) {
      errors.audience = 'Tu plan no incluye Reportes avanzados. Elige otra audiencia.'
    }
    if (NEEDS_ID.includes(values.targetType) && !values.targetId) errors.targetId = values.targetType === 'SERVICE' ? 'Elige el servicio.' : 'Elige a qué aplica el descuento.'
    if (values.targetType === 'SERVICE_CATEGORY' && !values.targetKey) errors.targetKey = 'Elige la categoría de servicios.'
    if (values.targetType === 'ATTRIBUTE') {
      if (!values.attributeKey.trim()) errors.attributeKey = 'Escribe el nombre del atributo.'
      if (!values.attributeValue.trim()) errors.attributeValue = 'Escribe el valor del atributo.'
    }
    const amount = parseAmount(values.discountValue)
    if (amount === undefined || amount <= 0) errors.discountValue = 'Escribe un descuento mayor que cero.'
    else if (values.discountType === 'PERCENTAGE' && amount > 100) errors.discountValue = 'El porcentaje debe estar entre 0 y 100.'
    const start = fromLocalInput(values.startsAt)
    const end = fromLocalInput(values.endsAt)
    if (!start) errors.startsAt = 'Elige cuándo empieza.'
    if (!end) errors.endsAt = 'Elige cuándo termina.'
    else if (start && Date.parse(end) <= Date.parse(start)) errors.endsAt = 'La fecha final debe ser posterior a la de inicio.'
    return errors
  }
}

export function buildInput(values: Values): PromotionInput {
  const attribute = values.targetType === 'ATTRIBUTE'
  return {
    name: values.name.trim(),
    targetType: values.targetType,
    targetId: NEEDS_ID.includes(values.targetType) ? values.targetId : null,
    targetKey: values.targetType === 'SERVICE_CATEGORY' ? values.targetKey : null,
    attributeKey: attribute ? values.attributeKey.trim() : null,
    attributeValue: attribute ? values.attributeValue.trim() : null,
    attributeOperator: attribute ? values.attributeOperator : null,
    discountType: values.discountType,
    discountValue: parseAmount(values.discountValue) ?? 0,
    startsAt: fromLocalInput(values.startsAt) ?? '',
    endsAt: fromLocalInput(values.endsAt) ?? '',
    enabled: values.enabled,
    audience: isServiceTarget(values.targetType) ? 'ALL' : values.audience,
  }
}