// ---------------------------------------------------------------- tiendas

export type StoreApplicationStatus = 'ACTIVE' | 'CONFIGURATION_PENDING' | 'PENDING_REVIEW' | 'REJECTED'
export type SubscriptionStatus = 'PENDING_SETUP' | 'TRIALING' | 'ACTIVE' | 'EXPIRED'
export type Capacity = 'PRODUCTS' | 'BRANCHES' | 'USERS'

/** `GET /me/stores`. */
export interface MyStore {
  storeId: string
  businessName: string
  logoUrl: string | null
  applicationStatus: StoreApplicationStatus
  isOwner: boolean
  roleNames: string[]
  /** S7: Dueño o Administrador, ve todas las sucursales; si no, solo las asignadas. Sin el dato (mock), todas. */
  storeWide?: boolean
  subscription: { status: SubscriptionStatus; planCode: string; planName: string; validThrough: string | null } | null
}

/** `GET /stores/{id}/profile` (`StoreProfileResponse`). */
export interface StoreProfile {
  id: string
  businessName: string
  nit: string
  businessEmail: string
  state: string
  description: string | null
  /** URL pública versionada (`?v=`); solo carga si la tienda está publicada. */
  logoUrl: string | null
  bannerUrl: string | null
  /** Contacto público que se muestra en el perfil de la tienda. */
  publicProfile?: StoreContact
  /** Qué ofrece el almacén (`BusinessType`); `PARTS` si el servidor no lo envía. */
  businessType?: BusinessType
}

/** `core.organization.BusinessType`. */
export type BusinessType = 'PARTS' | 'SERVICES' | 'BOTH'

/**
 * `GET /stores/{id}/business-type/impact?to=` (`BusinessTypeImpact`). Solo informa: cambiar el enfoque no toca
 * productos, servicios ni citas.
 */
export interface BusinessTypeImpact {
  from: BusinessType
  to: BusinessType
  publishedProducts: number
  activeServices: number
  upcomingBookings: number
  /** El nuevo enfoque exige productos y no hay ninguno publicado. */
  profileIncomplete: boolean
  /** Hay productos y servicios activos y se elige un enfoque único. */
  recommendBoth: boolean
}

/** Contacto público (`StorePublicContactRequest`). Redes como usuario, sin @ ni URL. */
export interface StoreContact {
  whatsapp?: string | null
  phone?: string | null
  website?: string | null
  instagram?: string | null
  facebook?: string | null
  tiktok?: string | null
}

export type StoreBrandAsset = 'logo' | 'banner'

/** `PATCH /stores/{id}` (`StoreUpdateRequest`): solo los campos presentes cambian. El NIT no se edita en la UI (D11). */
export interface StoreProfileUpdate {
  businessName?: string
  businessEmail?: string
  description?: string
  businessType?: BusinessType
  /** En cada campo: ausente no cambia, cadena vacía lo borra. */
  publicProfile?: Partial<Record<keyof StoreContact, string>>
}

/** Códigos de `StorePermissionCodes` que devuelve `GET /stores/{id}/my-permissions`. */
export type StorePermission =
  | 'STORE_READ'
  | 'STORE_UPDATE'
  | 'BRANCH_READ'
  | 'BRANCH_CREATE'
  | 'BRANCH_UPDATE'
  | 'BRANCH_DELETE'
  | 'PRODUCT_READ'
  | 'PRODUCT_CREATE'
  | 'PRODUCT_UPDATE'
  | 'PRODUCT_PUBLISH'
  | 'PRODUCT_DELETE'
  | 'PRODUCT_IMAGE_MANAGE'
  | 'INVENTORY_ADJUST'
  | 'INVENTORY_TRANSFER'
  | 'PROMOTION_READ'
  | 'PROMOTION_CREATE'
  | 'PROMOTION_UPDATE'
  | 'PROMOTION_DELETE'
  | 'ALERT_MANAGE'
  | 'ORDER_READ'
  | 'ANALYTICS_READ'
  | 'ORDER_UPDATE'
  | 'SHIPMENT_UPDATE'
  | 'COLLABORATOR_READ'
  | 'COLLABORATOR_MANAGE'
  | 'BOOKING_READ'
  | 'BOOKING_MANAGE'
  | 'QUESTION_ANSWER'
  | 'REVIEW_REPLY'
  | 'SERVICE_MANAGE'
  | 'AD_MANAGE'
