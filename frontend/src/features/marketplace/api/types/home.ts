import type { HomeServices } from '@/features/services/api/types'
import type { Product } from './product'

/** Punto del área elegida para el inicio; sin él el servidor devuelve datos de todo el país. */
export interface HomeQuery {
  lat?: number
  lng?: number
  cityCode?: string
}

/** Cifras reales de la plataforma (`GET /marketplace/home`). */
export interface PlatformStats {
  stores: number
  cities: number
  products: number
}

export interface HomeCategory {
  id: string
  code: string
  productCount: number
}

export interface HomeData {
  stats: PlatformStats
  /** Puede venir vacío. */
  popularSearches: string[]
  categories: HomeCategory[]
  nearby: Product[]
  /** Mezcla de anuncios (`sponsored`) y relleno orgánico. */
  featured: Product[]
  /** Categorías, cercanos y promociones de servicios; ausente si el origen no los informa. */
  services?: HomeServices
}

/** Ubicaciones de anuncio que se piden aparte de la búsqueda. */
export type AdPlacementQuery =
  | { placement: 'CATEGORY_TOP'; categoryId: string }
  | { placement: 'PRODUCT_RELATED'; productId: string }
