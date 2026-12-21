import type { ServicePromotion } from '@/features/services/api/types'

/** Contacto público que el almacén decide mostrar; redes como usuario, sin URL. */
export interface StoreContact {
  whatsapp?: string
  phone?: string
  website?: string
  instagram?: string
  facebook?: string
  tiktok?: string
  youtube?: string
  x?: string
  email?: string
}

/** Categorías de servicio del almacén (`ServiceCategory` del servidor). */
export type ServiceCategory =
  | 'MECHANICS'
  | 'ELECTRICAL'
  | 'ALIGNMENT_BALANCING'
  | 'TIRES'
  | 'LUBRICATION'
  | 'BODY_PAINT'
  | 'INSTALLATION'
  | 'DIAGNOSTICS'
  | 'AC'
  | 'OTHER'

/** Servicio que ofrece el almacén (instalación, alineación…). `priceFrom` en COP; sin él, «a cotizar». */
export interface StoreService {
  id: string
  category: ServiceCategory
  name: string
  description?: string
  /** «Desde», con la promoción vigente ya aplicada por el servidor. */
  priceFrom?: number
  /** Precio «desde» antes de la promoción. */
  basePriceFrom?: number
  promotion?: ServicePromotion
  durationMinutes?: number
  imageUrl?: string
  bookingEnabled: boolean
  /** Sedes que lo prestan. */
  branchIds: string[]
}

/** Qué vende el almacén (`business_type`): repuestos, servicios o ambos. */
export type BusinessType = 'PARTS' | 'SERVICES' | 'BOTH'

/** Horario semanal: días `mon..sun` con franjas `[«08:00», «18:00»]` y notas libres. */
export interface OpeningHours {
  mon?: [string, string][]
  tue?: [string, string][]
  wed?: [string, string][]
  thu?: [string, string][]
  fri?: [string, string][]
  sat?: [string, string][]
  sun?: [string, string][]
  notes?: string
}

/** Sucursal pública (`GET /marketplace/stores/{id}/branches`). */
export interface StoreBranch {
  id: string
  name: string
  address: string
  city?: string
  department?: string
  /** Sin ambas coordenadas la sede solo aparece en la lista, no en el mapa. */
  point?: { lat: number; lng: number }
  /** El punto es aproximado (centro de la ciudad o del barrio): la dirección escrita es la referencia. */
  approximate?: boolean
  phone?: string
  /** Ya resuelto por el servidor (cae al del almacén; ausente si el almacén desactivó WhatsApp). */
  whatsapp?: string
  openingHours?: OpeningHours
  /** `undefined` cuando la sede no publicó horario semanal. */
  openNow?: boolean
  serviceIds: string[]
}

/** Perfil público del almacén (`GET /marketplace/stores/{id}`). Nunca incluye NIT ni correo. */
export interface StoreProfile {
  id: string
  name: string
  description?: string
  logoUrl?: string
  bannerUrl?: string
  /** Ciudades de las sedes activas, sin repetir. */
  cities: string[]
  branchCount: number
  /** `YYYY-MM-DD`. */
  memberSince?: string
  /** Promedio con un decimal; `undefined` sin reseñas. */
  ratingAverage?: number
  ratingCount: number
  publishedProducts: number
  contact: StoreContact
  tagline?: string
  verified: boolean
  whatsappEnabled: boolean
  /** Plantilla con `{producto}` y `{enlace}`. */
  whatsappMessage?: string
  businessType: BusinessType
  services: StoreService[]
  featuredProductIds: string[]
}
