import { ApiError } from '@/lib/api'
import type { ProductService } from '../product-service'
import type { ProductRow } from '../types'
import {
  getStore,
  newId,
  requireActiveSubscription,
  requireCapacity,
  requirePermission,
  simulateNetwork,
} from './mock-state'
import { applyBulk } from './mock-product-bulk'
import { createMockProductCatalogMethods } from './mock-product-catalog-methods'
import {
  MAX_IMAGES,
  activeBranch,
  assertPublishable,
  checkImage,
  imageError,
  mockImage,
  notFound,
  resolvePlacements,
  resolveRules,
  universalWithRules,
  validation,
} from './mock-product-helpers'
import { commitManufacturer, resolveManufacturer } from './mock-product-manufacturers'

/** Productos simulados: una fila por producto y sucursal, igual que el API real. */
export function createMockProductService(): ProductService {
  return {
    ...createMockProductCatalogMethods(),

    async create(storeId, input, images = []) {
      await simulateNetwork(700)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_CREATE')
      requireActiveSubscription(store)
      requireCapacity(store, 'PRODUCTS')
      const placements = resolvePlacements(store, input)
      if (store.products.some((row) => row.sku && input.sku && row.sku.toLowerCase() === input.sku.toLowerCase())) {
        throw validation({ sku: 'Ya tienes un producto con este SKU.' })
      }
      if (images.length > MAX_IMAGES) throw imageError('Un producto admite hasta 10 imágenes.', 'PRODUCT_IMAGE_LIMIT')
      images.forEach(checkImage)
      // Todo o nada: se valida y resuelve todo antes de tocar el estado.
      const universal = input.universal === true
      if (universal && input.vehicleRules.length > 0) throw universalWithRules()
      const rules = universal ? [] : resolveRules(input.vehicleRules)
      const manufacturer = resolveManufacturer(storeId, input)
      const created = images.map((_, index) => mockImage(index, index === (input.mainImageIndex ?? 0)))
      if (input.publish) assertPublishable(store, manufacturer, created.length, rules.length, universal)
      const productId = newId('prod')
      const rows: ProductRow[] = placements.map(({ branch, quantity, price }) => ({
        id: productId,
        storeId,
        branchId: branch.id,
        branchName: branch.name,
        name: input.name,
        sku: input.sku || null,
        partNumber: input.partNumber || null,
        description: input.description,
        price,
        effectivePrice: price,
        discountAmount: 0,
        appliedPromotionName: null,
        appliedPromotionId: null,
        appliedPromotionAudience: null,
        photoCredit: null,
        rating: null,
        reviewCount: 0,
        quantity,
        manufacturerId: manufacturer.id,
        manufacturerName: manufacturer.name,
        manufacturerApproved: manufacturer.approved,
        categoryId: input.categoryId,
        state: input.publish ? 'ACTIVE' : 'INACTIVE',
        attributes: input.attributes ?? {},
        universal,
        vehicleRules: rules,
        images: created,
        minStock: null,
      }))
      commitManufacturer(storeId, manufacturer)
      store.products.unshift(...rows)
      return { ...(rows[0] as ProductRow) }
    },

    async addListing(storeId, productId, input) {
      await simulateNetwork(500)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_UPDATE')
      requireActiveSubscription(store)
      const source = store.products.find((row) => row.id === productId)
      if (!source) throw notFound()
      const branch = activeBranch(store, input.branchId)
      if (!(input.price >= 0.01)) throw validation({ price: 'El precio debe ser mayor que 0.' })
      if (!Number.isInteger(input.stock) || input.stock < 0) throw validation({ stock: 'Las existencias no pueden ser negativas.' })
      if (store.products.some((row) => row.id === productId && row.branchId === branch.id)) {
        throw new ApiError('El producto ya está listado en esa sucursal.', { status: 409, code: 'LISTING_ALREADY_EXISTS' })
      }
      const index = store.products.findLastIndex((row) => row.id === productId)
      store.products.splice(index + 1, 0, {
        ...source,
        branchId: branch.id,
        branchName: branch.name,
        price: input.price,
        effectivePrice: input.price,
        discountAmount: 0,
        appliedPromotionName: null,
        quantity: input.stock,
        minStock: null,
      })
    },

    async removeListing(storeId, productId, branchId) {
      await simulateNetwork(400)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_UPDATE')
      const rows = store.products.filter((row) => row.id === productId)
      if (rows.length === 0) throw notFound()
      if (!rows.some((row) => row.branchId === branchId)) {
        throw new ApiError('El producto no está listado en esa sucursal.', { status: 404, code: 'LISTING_NOT_FOUND' })
      }
      if (rows.length === 1) {
        throw new ApiError('Es el único listado del producto. Para quitarlo, borra el producto.', { status: 409, code: 'LAST_LISTING' })
      }
      store.products = store.products.filter((row) => !(row.id === productId && row.branchId === branchId))
    },

    async bulk(storeId, input) {
      await simulateNetwork(700)
      const store = getStore(storeId)
      return applyBulk(store, input)
    },

    async update(storeId, branchId, productId, input, newImages = []) {
      await simulateNetwork(600)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_UPDATE')
      const rows = store.products.filter((row) => row.id === productId)
      const target = rows.find((row) => row.branchId === branchId)
      if (!target) throw notFound()
      // Todo o nada: primero se valida y se calcula el resultado, después se aplica.
      newImages.forEach(checkImage)
      const removed = new Set(input.removeImageIds ?? [])
      const kept = target.images.filter((image) => !removed.has(image.id))
      const added = newImages.map((_, index) => mockImage(kept.length + index, false, `new:${index}`))
      const byRef = new Map([...kept, ...added].map((image) => [image.id, image]))
      const ordered = input.imageOrder
        ? [...input.imageOrder.flatMap((ref) => byRef.get(ref) ?? []), ...[...byRef.values()].filter((image) => !input.imageOrder?.includes(image.id))]
        : [...kept, ...added]
      if (ordered.length > MAX_IMAGES) throw imageError('Un producto admite hasta 10 imágenes.', 'PRODUCT_IMAGE_LIMIT')
      const mainId = input.mainImage ?? ordered.find((image) => image.isMain)?.id ?? ordered[0]?.id
      const images = ordered.map((image, index) => ({
        ...image,
        id: image.id.startsWith('new:') ? newId('img') : image.id,
        isMain: image.id === mainId,
        displayOrder: index,
      }))
      const universal = input.universal ?? target.universal
      if (universal && input.vehicleRules && input.vehicleRules.length > 0) throw universalWithRules()
      // Pasar a universal borra las reglas; quedarse universal las mantiene vacías.
      const rules = universal ? [] : input.vehicleRules ? resolveRules(input.vehicleRules) : target.vehicleRules
      const manufacturer =
        input.manufacturerId !== undefined || input.newManufacturerName !== undefined
          ? resolveManufacturer(storeId, input)
          : { id: target.manufacturerId, name: target.manufacturerName, approved: target.manufacturerApproved, isNew: false }
      if (input.publish) assertPublishable(store, manufacturer, images.length, rules.length, universal)
      commitManufacturer(storeId, manufacturer)
      // Datos del producto: se comparten entre sucursales. Precio y existencias: de la fila (sucursal).
      for (const row of rows) {
        if (input.name !== undefined) row.name = input.name
        if (input.sku !== undefined) row.sku = input.sku || null
        if (input.partNumber !== undefined) row.partNumber = input.partNumber || null
        if (input.description !== undefined) row.description = input.description
        row.manufacturerId = manufacturer.id
        row.manufacturerName = manufacturer.name
        row.manufacturerApproved = manufacturer.approved
        if (input.categoryId !== undefined) row.categoryId = input.categoryId
        row.universal = universal
        row.vehicleRules = rules
        row.images = images
        if (input.publish !== undefined) row.state = input.publish ? 'ACTIVE' : 'INACTIVE'
      }
      if (input.price !== undefined) {
        target.price = input.price
        target.effectivePrice = Math.max(0, input.price - target.discountAmount)
      }
      if (input.quantity !== undefined) target.quantity = input.quantity
      return { ...target }
    },

    async setPublished(storeId, productId, published) {
      await simulateNetwork(400)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_PUBLISH')
      if (published) requireActiveSubscription(store)
      const rows = store.products.filter((row) => row.id === productId)
      const first = rows[0]
      if (!first) throw notFound()
      if (published) {
        assertPublishable(store, { id: first.manufacturerId, name: first.manufacturerName, approved: first.manufacturerApproved }, first.images.length, first.vehicleRules.length, first.universal)
      }
      for (const row of rows) row.state = published ? 'ACTIVE' : 'INACTIVE'
    },

    async remove(storeId, productId) {
      await simulateNetwork(500)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_DELETE')
      if (!store.products.some((row) => row.id === productId)) throw notFound()
      store.products = store.products.filter((row) => row.id !== productId)
    },

    async uploadImages(storeId, productId, files) {
      await simulateNetwork(900)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_IMAGE_MANAGE')
      const rows = store.products.filter((row) => row.id === productId)
      if (rows.length === 0) throw notFound()
      const current = rows[0]?.images ?? []
      if (current.length + files.length > 10) {
        throw new ApiError('Un producto admite hasta 10 imágenes.', { status: 400, code: 'PRODUCT_IMAGE_LIMIT' })
      }
      for (const file of files) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          throw new ApiError('Solo se aceptan imágenes JPG, PNG o WebP.', { status: 400, code: 'PRODUCT_IMAGE_INVALID' })
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new ApiError('Cada imagen puede pesar hasta 5 MB.', { status: 413, code: 'PAYLOAD_TOO_LARGE' })
        }
      }
      const created = files.map((_, index) => mockImage(current.length + index, current.length === 0 && index === 0))
      for (const row of rows) row.images = [...current, ...created]
      return created
    },

    async setMainImage(storeId, productId, imageId) {
      await simulateNetwork(400)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_IMAGE_MANAGE')
      const rows = store.products.filter((row) => row.id === productId)
      if (rows.length === 0 || !rows[0]?.images.some((image) => image.id === imageId)) throw notFound()
      for (const row of rows) row.images = row.images.map((image) => ({ ...image, isMain: image.id === imageId }))
    },

    async removeImage(storeId, productId, imageId) {
      await simulateNetwork(400)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_IMAGE_MANAGE')
      const rows = store.products.filter((row) => row.id === productId)
      if (rows.length === 0) throw notFound()
      for (const row of rows) {
        const remaining = row.images.filter((image) => image.id !== imageId)
        const first = remaining[0]
        row.images = remaining.some((image) => image.isMain) || !first
          ? remaining
          : remaining.map((image) => ({ ...image, isMain: image.id === first.id }))
      }
    },
  }
}
