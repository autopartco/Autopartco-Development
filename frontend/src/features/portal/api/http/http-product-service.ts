import { apiRequest } from '@/lib/api'
import type { ProductService } from '../product-service'
import type {
  ManufacturerMatch,
  ProductBulkResult,
  ProductImage,
  ProductOptions,
  ProductRow,
  StoreManufacturer,
  VehicleMake,
  VehicleModel,
  VehicleVersion,
} from '../types'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'
import { allStoreProducts } from './store-products'

/** Multipart del backend: `data` es un Blob `application/json`; los archivos van en `field`. */
function productForm(data: unknown, field: 'images' | 'newImages', files: File[] = []): FormData {
  const form = new FormData()
  form.append('data', new Blob([JSON.stringify(data)], { type: 'application/json' }))
  for (const file of files) form.append(field, file, file.name)
  return form
}

/** `storesuite/products` (`StoreProductController`, `StoreProductImageController`). */
export function createHttpProductService(): ProductService {
  return {
    list: (storeId) => allStoreProducts(storeId),
    // Opciones públicas del catálogo (misma fuente que el marketplace).
    options: () => apiRequest<ProductOptions>('/marketplace/product-options'),
    listMakes: () => apiRequest<VehicleMake[]>('/marketplace/vehicles/makes'),
    listModels: (makeId) => apiRequest<VehicleModel[]>(`/marketplace/vehicles/makes/${encodeURIComponent(makeId)}/models`),
    listVersions: (modelId) => apiRequest<VehicleVersion[]>(`/marketplace/vehicles/models/${encodeURIComponent(modelId)}/versions`),
    listManufacturers: (storeId) => authRequest<StoreManufacturer[]>(storePath(storeId, '/manufacturers')),
    searchManufacturers: (storeId, q) =>
      q.trim().length < 2
        ? Promise.resolve([])
        : authRequest<ManufacturerMatch[]>(storePath(storeId, `/manufacturers/search?q=${encodeURIComponent(q.trim())}`)),
    createManufacturer: (storeId, input) =>
      authRequest<StoreManufacturer>(storePath(storeId, '/manufacturers'), { method: 'POST', body: input }),
    create: (storeId, input, images) =>
      authRequest<ProductRow>(storePath(storeId, '/products'), { method: 'POST', body: productForm(input, 'images', images) }),
    async addListing(storeId, productId, input) {
      await authRequest(storePath(storeId, `/products/${encodeURIComponent(productId)}/listings`), { method: 'POST', body: input })
    },
    async removeListing(storeId, productId, branchId) {
      await authRequest(
        storePath(storeId, `/products/${encodeURIComponent(productId)}/listings/${encodeURIComponent(branchId)}`),
        { method: 'DELETE' },
      )
    },
    bulk: (storeId, input) => authRequest<ProductBulkResult>(storePath(storeId, '/products/bulk'), { method: 'POST', body: input }),
    update: (storeId, branchId, productId, input, newImages) =>
      authRequest<ProductRow>(
        storePath(storeId, `/branches/${encodeURIComponent(branchId)}/products/${encodeURIComponent(productId)}`),
        { method: 'PATCH', body: productForm(input, 'newImages', newImages) },
      ),
    async setPublished(storeId, productId, published) {
      await authRequest(storePath(storeId, `/products/${encodeURIComponent(productId)}/publication`), {
        method: 'PATCH',
        body: { published },
      })
    },
    async remove(storeId, productId) {
      await authRequest(storePath(storeId, `/products/${encodeURIComponent(productId)}`), { method: 'DELETE' })
    },
    uploadImages(storeId, productId, files) {
      const form = new FormData()
      for (const file of files) form.append('files', file, file.name)
      return authRequest<ProductImage[]>(storePath(storeId, `/products/${encodeURIComponent(productId)}/images`), {
        method: 'POST',
        body: form,
      })
    },
    async setMainImage(storeId, productId, imageId) {
      await authRequest(
        storePath(storeId, `/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}/main`),
        { method: 'PATCH' },
      )
    },
    async removeImage(storeId, productId, imageId) {
      await authRequest(
        storePath(storeId, `/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`),
        { method: 'DELETE' },
      )
    },
  }
}
