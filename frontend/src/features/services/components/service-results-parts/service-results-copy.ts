import { MarketplaceError } from '@/features/marketplace/api/types'
import type { ServiceSort } from '../../api/types'
import { SERVICE_SORT_LABELS } from '../../lib/service-query'

export const SORT_ITEMS = (Object.keys(SERVICE_SORT_LABELS) as ServiceSort[]).map((value) => ({ value, label: SERVICE_SORT_LABELS[value] }))

/** Mensaje de error según el código del servidor; el resto cae en el genérico. */
export function errorCopy(error: unknown): { title: string; description: string } {
  const code = error instanceof MarketplaceError ? error.code : undefined
  if (code === 'SEARCH_RATE_LIMITED' || (error instanceof MarketplaceError && error.status === 429)) {
    return { title: 'Estás buscando muy rápido', description: 'Espera unos segundos y vuelve a intentarlo. Tus filtros se mantienen.' }
  }
  if (code === 'LOCATION_REQUIRED') {
    return {
      title: 'Necesitamos tu ubicación',
      description: 'Para buscar cerca activa «Cerca de mí» en los filtros y comparte tu ubicación, o elige tu ciudad arriba.',
    }
  }
  if (code?.startsWith('SEARCH_') || code === 'SERVICE_CATEGORY_INVALID') {
    return {
      title: 'No pudimos interpretar la búsqueda',
      description: 'Revisa los filtros, por ejemplo quita el precio o el radio, e inténtalo de nuevo.',
    }
  }
  return {
    title: 'No pudimos cargar los servicios',
    description: 'El listado no respondió. Revisa tu conexión e inténtalo de nuevo; tus filtros se mantienen.',
  }
}

export interface ChipSpec {
  key: string
  label: string
  remove: () => void
}
