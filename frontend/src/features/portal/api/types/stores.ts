import type { components } from '@/lib/api-schema'
import type { NoNull } from './util'

type Schemas = components['schemas']

// ---------------------------------------------------------------- tiendas

export type StoreApplicationStatus = 'ACTIVE' | 'CONFIGURATION_PENDING' | 'PENDING_REVIEW' | 'REJECTED'
export type SubscriptionStatus = 'PENDING_SETUP' | 'TRIALING' | 'ACTIVE' | 'EXPIRED'
export type Capacity = 'PRODUCTS' | 'BRANCHES' | 'USERS'

/**
 * `GET /me/stores`. `storeWide`: Dueño o Administrador, ve todas las sucursales; si no, solo las asignadas.
 * (El contrato tipa `subscription.status` como texto; el frontend lo acota a `SubscriptionStatus`.)
 */
export type MyStore = Omit<Schemas['MyStoreResponse'], 'subscription'> & {
  subscription: (Omit<NonNullable<Schemas['MyStoreResponse']['subscription']>, 'status'> & { status: SubscriptionStatus }) | null
}

/**
 * `GET /stores/{id}/profile` (`StoreProfileResponse`). `logoUrl` es una URL pública versionada (`?v=`) y solo carga
 * si la tienda está publicada. `publicProfile`: contacto público que se muestra en el perfil de la tienda.
 */
export type StoreProfile = Schemas['StoreProfileResponse']

/** `core.organization.BusinessType`. */
export type BusinessType = Schemas['StoreProfileResponse']['businessType']

/**
 * `GET /stores/{id}/business-type/impact?to=` (`BusinessTypeImpact`). Solo informa: cambiar el enfoque no toca
 * productos, servicios ni citas.
 */
export type BusinessTypeImpact = Schemas['BusinessTypeImpact']

/** Contacto público (`StorePublicContactRequest`). Redes como usuario, sin @ ni URL. */
export type StoreContact = Schemas['StorePublicContactRequest']

export type StoreBrandAsset = 'logo' | 'banner'

/**
 * `PATCH /stores/{id}` (`StoreUpdateRequest`): solo los campos presentes cambian. El NIT no se edita en la UI (D11),
 * por eso se omite. En `publicProfile`, cada campo ausente no cambia y la cadena vacía lo limpia.
 */
export type StoreProfileUpdate = Omit<NoNull<Schemas['StoreUpdateRequest']>, 'nit' | 'publicProfile'> & {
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
