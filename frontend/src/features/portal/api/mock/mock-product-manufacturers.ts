import { ApiError } from '@/lib/api'
import type { StoreManufacturer } from '../types'
import { MOCK_OPTIONS, newId } from './mock-state'
import { validation } from './mock-product-helpers'

export const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[b.length] ?? 0
}

/** Similitud simple 0..1: contención o distancia de edición relativa al nombre más largo. */
export function similarity(query: string, name: string): number {
  const q = normalize(query)
  const n = normalize(name)
  if (!q || !n) return 0
  if (q === n) return 1
  if (n.includes(q) || q.includes(n)) return 0.8
  return Math.max(0, 1 - distance(q, n) / Math.max(q.length, n.length))
}

const manufacturersByStore = new Map<string, StoreManufacturer[]>()

export function manufacturersOf(storeId: string): StoreManufacturer[] {
  let list = manufacturersByStore.get(storeId)
  if (!list) {
    list = MOCK_OPTIONS.manufacturers.map((item) => ({ ...item, approved: true }))
    manufacturersByStore.set(storeId, list)
  }
  return list
}

export const byName = (a: StoreManufacturer, b: StoreManufacturer) => a.name.localeCompare(b.name, 'es')


export const MAX_PENDING_MANUFACTURERS = 20

export interface ResolvedManufacturer extends StoreManufacturer {
  /** Fabricante nuevo (pendiente) que se guarda junto con el producto. */
  isNew: boolean
}

/** Exactamente uno de `manufacturerId` / `newManufacturerName`; no escribe nada hasta `commitManufacturer`. */
export function resolveManufacturer(storeId: string, input: { manufacturerId?: string; newManufacturerName?: string; confirmNewManufacturer?: boolean }): ResolvedManufacturer {
  const list = manufacturersOf(storeId)
  if (Boolean(input.manufacturerId) === Boolean(input.newManufacturerName?.trim())) {
    throw validation({ manufacturerId: 'Elige un fabricante o escribe el nombre de uno nuevo.' })
  }
  if (input.manufacturerId) {
    const found = list.find((item) => item.id === input.manufacturerId)
    if (!found) throw validation({ manufacturerId: 'Ese fabricante no está disponible para tu almacén.' })
    return { ...found, isNew: false }
  }
  const name = (input.newManufacturerName ?? '').trim().replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 100) throw validation({ newManufacturerName: 'El nombre debe tener entre 2 y 100 caracteres.' })
  const exact = list.find((item) => normalize(item.name) === normalize(name))
  if (exact) return { ...exact, isNew: false }
  const similar = list.filter((item) => similarity(name, item.name) >= 0.6).toSorted(byName)
  if (similar.length > 0 && !input.confirmNewManufacturer) {
    throw new ApiError('Ya hay fabricantes con un nombre parecido.', {
      status: 409,
      code: 'MANUFACTURER_SIMILAR',
      details: similar.map(({ id, name: similarName }) => ({ id, name: similarName })),
    })
  }
  if (list.filter((item) => !item.approved).length >= MAX_PENDING_MANUFACTURERS) {
    throw new ApiError('Tienes demasiados fabricantes pendientes de revisión.', { status: 409, code: 'MANUFACTURER_PENDING_LIMIT' })
  }
  return { id: newId('man'), name, approved: false, isNew: true }
}

export function commitManufacturer(storeId: string, manufacturer: ResolvedManufacturer): void {
  if (!manufacturer.isNew) return
  manufacturersOf(storeId).push({ id: manufacturer.id, name: manufacturer.name, approved: manufacturer.approved })
}
