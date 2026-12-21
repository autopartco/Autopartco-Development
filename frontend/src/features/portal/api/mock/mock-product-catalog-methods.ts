import { ApiError } from '@/lib/api'
import type { ProductService } from '../product-service'
import type { StoreManufacturer } from '../types'
import { getStore, MOCK_OPTIONS, MOCK_VEHICLES, newId, requirePermission, simulateNetwork } from './mock-state'
import { validation } from './mock-product-helpers'
import { byName, manufacturersOf, normalize, similarity } from './mock-product-manufacturers'

type CatalogMethods = Pick<
  ProductService,
  'listManufacturers' | 'searchManufacturers' | 'createManufacturer' | 'list' | 'options' | 'listMakes' | 'listModels' | 'listVersions'
>

/** Fabricantes, catálogo de vehículos y listado de productos simulados. */
export function createMockProductCatalogMethods(): CatalogMethods {
  return {
    async listManufacturers(storeId) {
      await simulateNetwork(250)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_CREATE')
      return manufacturersOf(storeId).map((item) => ({ ...item })).toSorted(byName)
    },

    async searchManufacturers(storeId, q) {
      await simulateNetwork(200)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_CREATE')
      if (q.trim().length < 2) return []
      return manufacturersOf(storeId)
        .map((item) => ({ ...item, similarity: similarity(q, item.name) }))
        .filter((item) => item.similarity >= 0.5)
        .toSorted((a, b) => b.similarity - a.similarity)
        .slice(0, 8)
    },

    async createManufacturer(storeId, input) {
      await simulateNetwork(500)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_CREATE')
      const name = input.name.trim().replace(/\s+/g, ' ')
      if (name.length < 2 || name.length > 100) throw validation({ name: 'El nombre debe tener entre 2 y 100 caracteres.' })
      const list = manufacturersOf(storeId)
      const exact = list.find((item) => normalize(item.name) === normalize(name))
      if (exact) return { ...exact }
      const similar = list.filter((item) => similarity(name, item.name) >= 0.6).toSorted(byName)
      if (similar.length > 0 && !input.confirmNew) {
        throw new ApiError('Ya hay fabricantes con un nombre parecido.', {
          status: 409,
          code: 'MANUFACTURER_SIMILAR',
          details: similar.map(({ id, name: similarName }) => ({ id, name: similarName })),
        })
      }
      const created: StoreManufacturer = { id: newId('man'), name, approved: false }
      list.push(created)
      return { ...created }
    },

    async list(storeId) {
      await simulateNetwork()
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_READ')
      return store.products.map((row) => ({ ...row }))
    },

    async options() {
      await simulateNetwork(250)
      return MOCK_OPTIONS
    },

    async listMakes() {
      await simulateNetwork(200)
      return MOCK_VEHICLES.map(({ id, name }) => ({ id, name })).toSorted((a, b) => a.name.localeCompare(b.name, 'es'))
    },

    async listModels(makeId) {
      await simulateNetwork(250)
      const make = MOCK_VEHICLES.find((item) => item.id === makeId)
      if (!make) throw new ApiError('No encontramos esa marca.', { status: 404, code: 'VEHICLE_MAKE_NOT_FOUND' })
      return make.models.map(({ id, name }) => ({ id, name })).toSorted((a, b) => a.name.localeCompare(b.name, 'es'))
    },

    async listVersions(modelId) {
      await simulateNetwork(250)
      const model = MOCK_VEHICLES.flatMap((make) => make.models).find((item) => item.id === modelId)
      if (!model) throw new ApiError('No encontramos ese modelo.', { status: 404, code: 'VEHICLE_MODEL_NOT_FOUND' })
      return model.versions.map((version) => ({ ...version }))
    },
  }
}
