import { ApiError } from '@/lib/api'
import type { ProductBulkAction, ProductBulkInput, ProductBulkPriceMode, ProductBulkResult, ProductRow, PublishBlocker, StorePermission } from '../types'
import { type MockStore, requireActiveSubscription, requirePermission } from './mock-state'
import { activeBranch, assertPublishable, notFound, validation } from './mock-product-helpers'

const BULK_MAX = 500
const BULK_DELETE_MAX = 50
const BULK_PERMISSION: Record<ProductBulkAction, StorePermission> = {
  PUBLISH: 'PRODUCT_PUBLISH',
  UNPUBLISH: 'PRODUCT_PUBLISH',
  DELETE: 'PRODUCT_DELETE',
  PRICE: 'PRODUCT_UPDATE',
}

const MAX_PRICE = 9_999_999_999

/** `PERCENT`: variación con signo sobre el precio actual; `AMOUNT`: precio absoluto. Redondeado al peso. */
function adjustedPrice(price: number, mode: ProductBulkPriceMode, value: number): number {
  return Math.round(mode === 'PERCENT' ? price * (1 + value / 100) : value)
}

/** Misma semántica que `BulkProductAction`: `DELETE` y `PRICE` todo o nada; `PUBLISH` lo que se pueda. */
export function applyBulk(store: MockStore, input: ProductBulkInput): ProductBulkResult {
  requirePermission(store, BULK_PERMISSION[input.action])
  const ids = [...new Set(input.productIds)]
  if (ids.length === 0 || ids.length > BULK_MAX) throw validation({ productIds: `Selecciona entre 1 y ${BULK_MAX} productos.` })
  if (input.action === 'DELETE' && ids.length > BULK_DELETE_MAX) {
    throw new ApiError(`Elimina hasta ${BULK_DELETE_MAX} productos a la vez.`, {
      status: 400,
      code: 'BULK_DELETE_LIMIT',
      details: { max: BULK_DELETE_MAX },
    })
  }
  const owned = ids.filter((id) => store.products.some((row) => row.id === id))
  const missing = ids.filter((id) => !owned.includes(id))
  const skipped: ProductBulkResult['skipped'] = []

  if (input.action === 'DELETE') {
    if (missing.length > 0) throw notFound()
    store.products = store.products.filter((row) => !owned.includes(row.id))
    return { affected: owned.length, skipped }
  }

  if (input.action === 'PRICE') {
    if (!input.branchId) throw validation({ branchId: 'Elige la sucursal donde cambia el precio.' })
    if (input.priceMode !== 'PERCENT' && input.priceMode !== 'AMOUNT') throw validation({ priceMode: 'Elige si ajustas por porcentaje o por valor.' })
    const value = input.value
    if (value === undefined || !Number.isFinite(value)) throw validation({ value: 'Escribe el valor del ajuste.' })
    activeBranch(store, input.branchId)
    if (missing.length > 0) throw notFound()
    const targets = store.products.filter((row) => owned.includes(row.id) && row.branchId === input.branchId)
    if (targets.length !== owned.length) {
      throw new ApiError('Algún producto no está listado en esa sucursal.', { status: 404, code: 'LISTING_NOT_FOUND' })
    }
    const percent = input.priceMode === 'PERCENT'
    if (percent ? value < -90 || value > 500 : value <= 0) {
      throw new ApiError(percent ? 'La variación debe estar entre -90% y +500%.' : 'El precio debe ser mayor que 0.', {
        status: 400,
        code: 'INVALID_PRICE_VALUE',
      })
    }
    const prices = targets.map((row) => adjustedPrice(row.price, input.priceMode as ProductBulkPriceMode, value))
    if (prices.some((price) => price < 1 || price > MAX_PRICE)) {
      throw new ApiError('El precio resultante debe estar entre 1 y 9.999.999.999 pesos.', { status: 400, code: 'INVALID_PRICE' })
    }
    targets.forEach((row, index) => {
      const price = prices[index] as number
      row.price = price
      row.effectivePrice = Math.max(0, price - row.discountAmount)
    })
    return { affected: targets.length, skipped }
  }

  const publish = input.action === 'PUBLISH'
  if (publish) requireActiveSubscription(store)
  for (const id of missing) skipped.push({ productId: id, code: 'PRODUCT_NOT_FOUND' })
  let affected = 0
  for (const id of owned) {
    const rows = store.products.filter((row) => row.id === id)
    const first = rows[0] as ProductRow
    if (publish) {
      try {
        assertPublishable(store, { id: first.manufacturerId, name: first.manufacturerName, approved: first.manufacturerApproved }, first.images.length, first.vehicleRules.length, first.universal)
      } catch (error) {
        const blocker = error instanceof ApiError && Array.isArray(error.details) ? (error.details[0] as PublishBlocker | undefined) : undefined
        skipped.push({ productId: id, code: blocker?.code ?? 'PRODUCT_NOT_PUBLISHABLE' })
        continue
      }
    }
    for (const row of rows) row.state = publish ? 'ACTIVE' : 'INACTIVE'
    affected += 1
  }
  return { affected, skipped }
}
