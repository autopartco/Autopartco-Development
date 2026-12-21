import { ApiError } from '@/lib/api'
import { PLACEHOLDER_IMAGES } from '@/lib/images'
import type { Branch, ProductCreateInput, ProductImage, PublishBlocker, StoreManufacturer, VehicleRule, VehicleRuleInput } from '../types'
import { type MockStore, MOCK_VEHICLES, mockRuleFor, newId, requireActiveSubscription } from './mock-state'

export function notFound(): ApiError {
  return new ApiError('No encontramos ese producto en tu almacén.', { status: 404, code: 'PRODUCT_NOT_FOUND' })
}

export function validation(fieldErrors: Record<string, string>): ApiError {
  return new ApiError('Hay datos por corregir.', { status: 400, code: 'VALIDATION_ERROR', fieldErrors })
}

export const MAX_IMAGES = 10

export function imageError(message: string, code: string): ApiError {
  return new ApiError(message, { status: 400, code })
}

export function checkImage(file: File): void {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw imageError('Solo se aceptan imágenes JPG, PNG o WebP.', 'PRODUCT_IMAGE_INVALID')
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new ApiError('Cada imagen puede pesar hasta 5 MB.', { status: 413, code: 'PAYLOAD_TOO_LARGE' })
  }
}

/** La simulación no sube el archivo: usa la imagen genérica del sistema en todas las variantes. */
export function mockImage(order: number, isMain: boolean, id = newId('img')): ProductImage {
  return {
    id,
    url: PLACEHOLDER_IMAGES.product,
    thumbUrl: PLACEHOLDER_IMAGES.product,
    cardUrl: PLACEHOLDER_IMAGES.product,
    isMain,
    displayOrder: order,
    createdAt: new Date().toISOString().slice(0, 19),
  }
}

/** 400 `VALIDATION_ERROR` con `details.vehicleRules`: un producto universal no lleva reglas. */
export function universalWithRules(): ApiError {
  return validation({ vehicleRules: 'Un producto universal no lleva reglas de vehículo.' })
}

function invalidRule(index: number, field: string, message: string): ApiError {
  return new ApiError('Hay reglas de vehículo por corregir.', {
    status: 400,
    code: 'VEHICLE_RULE_INVALID',
    details: [{ index, field, code: 'INCOHERENT', message }],
  })
}

/** Valida coherencia contra el catálogo y normaliza como el servidor: sin duplicados ni reglas contenidas en otra. */
export function resolveRules(input: VehicleRuleInput[]): VehicleRule[] {
  if (input.length > 100) throw new ApiError('Máximo 100 reglas de vehículo.', { status: 400, code: 'VEHICLE_RULE_INVALID', details: [] })
  const rules = input.map((rule, index) => {
    const make = MOCK_VEHICLES.find((item) => item.id === rule.makeId)
    if (!make) throw invalidRule(index, 'makeId', 'Esa marca no existe.')
    if (rule.versionId && !rule.modelId) throw invalidRule(index, 'modelId', 'Para elegir una versión primero elige el modelo.')
    const model = rule.modelId ? make.models.find((item) => item.id === rule.modelId) : undefined
    if (rule.modelId && !model) throw invalidRule(index, 'modelId', 'Ese modelo no pertenece a la marca.')
    const version = rule.versionId ? model?.versions.find((item) => item.id === rule.versionId) : undefined
    if (rule.versionId && !version) throw invalidRule(index, 'versionId', 'Esa versión no pertenece al modelo.')
    return mockRuleFor(rule.versionId ?? rule.modelId ?? rule.makeId)
  })
  const covers = (outer: VehicleRule, inner: VehicleRule) =>
    outer.makeId === inner.makeId &&
    (outer.modelId === null || outer.modelId === inner.modelId) &&
    (outer.versionId === null || outer.versionId === inner.versionId)
  return rules.filter((rule, index) => !rules.some((other, otherIndex) => covers(other, rule) && (!covers(rule, other) || otherIndex < index) && otherIndex !== index))
}

/** 409 `PRODUCT_NOT_PUBLISHABLE` con lo que falta; stock 0 no bloquea. */
export function assertPublishable(store: MockStore, manufacturer: StoreManufacturer, imageCount: number, ruleCount: number, universal: boolean): void {
  const blockers: PublishBlocker[] = []
  if (imageCount === 0) blockers.push({ code: 'NO_IMAGES', message: 'Agrega al menos una imagen.' })
  if (!universal && ruleCount === 0) blockers.push({ code: 'NO_VEHICLES', message: 'Indica los vehículos compatibles o marca el producto como universal.' })
  if (!manufacturer.name) blockers.push({ code: 'MANUFACTURER_INVALID', message: 'El fabricante no es válido.' })
  try {
    requireActiveSubscription(store)
  } catch {
    blockers.push({ code: 'SUBSCRIPTION_INACTIVE', message: 'Tu suscripción no está activa.' })
  }
  if (blockers.length > 0) {
    throw new ApiError('Al producto le falta algo para publicarse.', { status: 409, code: 'PRODUCT_NOT_PUBLISHABLE', details: blockers })
  }
}

export function activeBranch(store: MockStore, branchId: string): Branch {
  const branch = store.branches.find((candidate) => candidate.id === branchId && candidate.state === 'ACTIVE')
  if (!branch) throw new ApiError('Esa sucursal no existe o está inactiva.', { status: 404, code: 'BRANCH_NOT_FOUND' })
  return branch
}

/**
 * Sucursales del alta como en `ProductCreateRequest`: o `branchId` + `quantity`, o `listings`
 * (1 a número de sucursales, sin repetir). Sin `price` por sucursal se usa el precio general.
 */
export function resolvePlacements(store: MockStore, input: ProductCreateInput): { branch: Branch; quantity: number; price: number }[] {
  const single = input.branchId !== undefined && input.quantity !== undefined
  const listings = input.listings ?? []
  if (single === listings.length > 0) {
    throw validation({ listings: 'Indica una sucursal con existencias o la lista de sucursales, no ambas.' })
  }
  const requested = single ? [{ branchId: input.branchId as string, quantity: input.quantity as number, price: undefined }] : listings
  if (requested.length > store.branches.length) throw validation({ listings: 'Hay más sucursales que las de tu almacén.' })
  const seen = new Set<string>()
  return requested.map((listing, index) => {
    if (seen.has(listing.branchId)) throw validation({ [`listings[${index}].branchId`]: 'No repitas la misma sucursal.' })
    seen.add(listing.branchId)
    if (!Number.isInteger(listing.quantity) || listing.quantity < 0) {
      throw validation({ [`listings[${index}].quantity`]: 'Las existencias no pueden ser negativas.' })
    }
    if (listing.price !== undefined && !(listing.price >= 0.01)) {
      throw validation({ [`listings[${index}].price`]: 'El precio debe ser mayor que 0.' })
    }
    return { branch: activeBranch(store, listing.branchId), quantity: listing.quantity, price: listing.price ?? input.price }
  })
}
