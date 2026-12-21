import { MarketplaceError } from '../../api/types'
import type { SearchState } from '../../lib/search-query'

export const CLEARED_FILTERS: Partial<SearchState> = {
  category: undefined,
  manufacturers: [],
  store: undefined,
  makeId: undefined,
  modelId: undefined,
  versionId: undefined,
  year: undefined,
  minPrice: undefined,
  maxPrice: undefined,
  inStock: false,
  onSale: false,
  cityCode: undefined,
  near: false,
  radiusKm: undefined,
  minRating: undefined,
  minProductRating: undefined,
  universal: false,
}

/** Mensaje de error según el código del servidor; el resto cae en el genérico. */
export function errorCopy(error: unknown): { title: string; description: string } {
  const code = error instanceof MarketplaceError ? error.code : undefined
  if (code === 'SEARCH_RATE_LIMITED' || (error instanceof MarketplaceError && error.status === 429)) {
    return {
      title: 'Estás buscando muy rápido',
      description: 'Espera unos segundos y vuelve a intentarlo. Tus filtros se mantienen.',
    }
  }
  if (code === 'LOCATION_REQUIRED') {
    return {
      title: 'Necesitamos tu ubicación',
      description: 'Para ordenar por cercanía activa «Cerca de mí» en los filtros, o elige otro orden.',
    }
  }
  if (code === 'VEHICLE_FILTER_INVALID') {
    return {
      title: 'El filtro de vehículo no es válido',
      description: 'Elige primero la marca y luego el modelo, o quita el filtro de vehículo.',
    }
  }
  if (code?.startsWith('SEARCH_')) {
    return {
      title: 'No pudimos interpretar la búsqueda',
      description: 'Revisa los filtros o el texto, por ejemplo quita el precio o el radio, e inténtalo de nuevo.',
    }
  }
  return {
    title: 'No pudimos cargar los repuestos',
    description: 'El catálogo no respondió. Revisa tu conexión e inténtalo de nuevo; tus filtros se mantienen.',
  }
}
