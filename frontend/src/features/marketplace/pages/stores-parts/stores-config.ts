import type { BusinessType, StoreSearchItem } from '../../api/types'

export const PAGE_SIZE = 24

export type TypeFilter = 'all' | 'parts' | 'services'
export type StoreOrder = 'relevance' | 'name' | 'rating' | 'catalog'

export const TYPE_PARAM = 'tipo'
export const ORDER_PARAM = 'orden'

export const TYPE_OPTIONS: readonly { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'parts', label: 'Repuestos' },
  { value: 'services', label: 'Servicios' },
]

export const ORDER_OPTIONS: readonly { value: StoreOrder; label: string }[] = [
  { value: 'relevance', label: 'Relevancia' },
  { value: 'name', label: 'Nombre (A-Z)' },
  { value: 'rating', label: 'Mejor calificadas' },
  { value: 'catalog', label: 'Más repuestos' },
]

export const TYPE_MATCH: Record<TypeFilter, readonly BusinessType[]> = {
  all: ['PARTS', 'SERVICES', 'BOTH'],
  parts: ['PARTS', 'BOTH'],
  services: ['SERVICES', 'BOTH'],
}

export function oneOf<T extends string>(options: readonly { value: T }[], raw: string | null, fallback: T): T {
  return options.find((option) => option.value === raw)?.value ?? fallback
}

/** El servidor solo filtra por texto y ciudad; el tipo y el orden se aplican sobre la página recibida. */
export function arrange(items: StoreSearchItem[], type: TypeFilter, order: StoreOrder): StoreSearchItem[] {
  const shown = items.filter((item) => TYPE_MATCH[type].includes(item.businessType))
  if (order === 'name') return shown.toSorted((a, b) => a.name.localeCompare(b.name, 'es'))
  if (order === 'rating') return shown.toSorted((a, b) => (b.rating.average ?? -1) - (a.rating.average ?? -1) || b.rating.count - a.rating.count)
  if (order === 'catalog') return shown.toSorted((a, b) => b.publishedProducts - a.publishedProducts)
  return shown
}
