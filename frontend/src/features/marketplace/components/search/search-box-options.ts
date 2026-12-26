import type { CSSProperties } from 'react'
import type { ServiceCategory, SearchSuggestions, SuggestionKind } from '../../api/types'

/** Escalonado corto de las sugerencias: 25 ms por grupo. */
export const groupDelay = (index: number) => ({ '--ap-delay': `${index * 25}ms` }) as CSSProperties

export const KIND_LABEL: Record<SuggestionKind, string> = {
  CATEGORY: 'Categoría',
  MANUFACTURER: 'Fabricante',
  VEHICLE: 'Vehículo',
  QUERY: 'Búsqueda frecuente',
}

export type Option =
  | { type: 'term'; id: string; term: string; kind: SuggestionKind }
  | { type: 'product'; id: string; productId: string; name: string; price: number; partNumber?: string; imageUrl?: string }
  | { type: 'serviceCategory'; id: string; category: ServiceCategory }
  | { type: 'service'; id: string; serviceId: string; name: string; category: ServiceCategory; storeName: string }
  | { type: 'store'; id: string; storeId: string; name: string; logoUrl?: string; city?: string }

/** "/" no debe robar la tecla mientras se escribe en otro campo. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/** Opciones planas de la lista de sugerencias, en el orden en que se muestran. */
export function buildOptions(data: SearchSuggestions | undefined): Option[] {
  if (!data) return []
  return [
    ...data.suggestions.map((item, index): Option => ({ type: 'term', id: `t${index}`, term: item.term, kind: item.kind })),
    ...data.products.map(
      (product): Option => ({
        type: 'product',
        id: `p${product.listingKey}`,
        productId: product.id,
        name: product.name,
        price: product.price,
        partNumber: product.partNumber,
        imageUrl: product.images[0]?.thumbUrl ?? product.images[0]?.cardUrl,
      }),
    ),
    ...data.serviceCategories.map((category): Option => ({ type: 'serviceCategory', id: `c${category}`, category })),
    ...data.services.map(
      (service): Option => ({
        type: 'service',
        id: `s${service.id}`,
        serviceId: service.id,
        name: service.name,
        category: service.category,
        storeName: service.storeName,
      }),
    ),
    ...data.stores.map(
      (store): Option => ({ type: 'store', id: `a${store.id}`, storeId: store.id, name: store.name, logoUrl: store.logoUrl, city: store.city }),
    ),
  ]
}
