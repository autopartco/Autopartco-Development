import type { ProductCreateInput, ProductRow, ProductUpdateInput } from '../../api/types'
import { createImagePart, editImagePart, galleryChanged, mainKeyFrom } from '../../lib/product-gallery'
import { toRuleInputs } from '../../lib/vehicle-rules'
import type { Intent, Job, Values } from './model'

export function buildJob(mode: 'create' | 'edit', intent: Intent, current: Values, rows: ProductRow[], first: ProductRow | undefined): Job | 'missing' | 'unchanged' {
  const price = Number(current.price)
  const quantity = Number(current.quantity)
  const newName = current.newManufacturerName.trim()
  if (mode === 'create') {
    const part = createImagePart(current.gallery, current.mainKey)
    const listings = current.listings.map((listing) => ({
      branchId: listing.branchId,
      quantity: Number(listing.quantity),
      ...(listing.price ? { price: Number(listing.price) } : {}),
    }))
    const only = listings[0]
    // Una sola sucursal sin precio propio: forma clásica `branchId` + `quantity`; si no, `listings`.
    const placement = listings.length === 1 && only && only.price === undefined ? { branchId: only.branchId, quantity: only.quantity } : { listings }
    const input: ProductCreateInput = {
      ...placement,
      name: current.name.trim(),
      sku: current.sku.trim() || undefined,
      partNumber: current.partNumber.trim() || undefined,
      description: current.description.trim(),
      price,
      categoryId: current.categoryId,
      ...(current.manufacturerId ? { manufacturerId: current.manufacturerId } : { newManufacturerName: newName, ...(current.confirmNewManufacturer ? { confirmNewManufacturer: true } : {}) }),
      universal: current.universal,
      vehicleRules: current.universal ? [] : toRuleInputs(current.vehicleRules),
      ...(part.mainImageIndex !== undefined ? { mainImageIndex: part.mainImageIndex } : {}),
      publish: intent === 'publish',
    }
    return { mode: 'create', input, files: part.files }
  } else {
    const row = rows.find((candidate) => candidate.branchId === current.branchId) ?? first
    if (!row) return 'missing'
    const input: ProductUpdateInput = {}
    if (current.name.trim() !== row.name) input.name = current.name.trim()
    if (current.sku.trim() !== (row.sku ?? '')) input.sku = current.sku.trim()
    if (current.partNumber.trim() !== (row.partNumber ?? '')) input.partNumber = current.partNumber.trim()
    if (current.description.trim() !== row.description) input.description = current.description.trim()
    if (newName) {
      input.newManufacturerName = newName
      if (current.confirmNewManufacturer) input.confirmNewManufacturer = true
    } else if (current.manufacturerId !== row.manufacturerId) input.manufacturerId = current.manufacturerId
    if (current.categoryId !== row.categoryId) input.categoryId = current.categoryId
    if (price !== row.price) input.price = price
    if (quantity !== row.quantity) input.quantity = quantity
    const currentRules = toRuleInputs(row.vehicleRules)
    const nextRules = toRuleInputs(current.vehicleRules)
    const key = (rule: { makeId: string; modelId?: string; versionId?: string }) => `${rule.makeId}:${rule.modelId ?? ''}:${rule.versionId ?? ''}`
    const rulesChanged = nextRules.length !== currentRules.length || !nextRules.every((rule) => currentRules.some((other) => key(other) === key(rule)))
    if (current.universal) {
      // Universal: nunca se envían reglas; pasar a universal las borra en el servidor.
      if (!row.universal) input.universal = true
    } else if (row.universal) {
      input.universal = false
      input.vehicleRules = nextRules
    } else if (rulesChanged) input.vehicleRules = nextRules
    const part = editImagePart(row.images, mainKeyFrom(row.images), current.gallery, current.mainKey)
    if (part.removeImageIds) input.removeImageIds = part.removeImageIds
    if (part.imageOrder) input.imageOrder = part.imageOrder
    if (part.mainImage) input.mainImage = part.mainImage
    if (intent === 'publish') input.publish = true
    if (intent === 'unpublish') input.publish = false
    if (Object.keys(input).length === 0 && !galleryChanged(part)) {
      return 'unchanged'
    }
    return { mode: 'edit', branchId: row.branchId, productId: row.id, input, files: part.files }
  }
}
