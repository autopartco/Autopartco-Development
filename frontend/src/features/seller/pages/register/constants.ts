import type { BusinessType, LegalType, SellerDocumentKey, StoreApplicationStatus } from '../../api/types'

export const ACCOUNT_PREFIX = 'vendedor-'
export const STORE_FIELDS = ['businessName', 'nit', 'businessEmail'] as const
export const LEGAL_TYPES: { value: LegalType; label: string; hint: string }[] = [
  { value: 'NATURAL_PERSON', label: 'Persona natural', hint: 'El almacén está a tu nombre.' },
  { value: 'LEGAL_ENTITY', label: 'Empresa (persona jurídica)', hint: 'El almacén es una sociedad con NIT propio.' },
]
export const LOGIN_FOR_SELLER = `/ingresar?next=${encodeURIComponent('/vender/registro')}`
export const LINK_CLASS = 'inline-flex min-h-11 items-center font-medium text-ap-red underline-offset-4 hover:text-ap-red-hover hover:underline'

export const CRUMBS = [
  { label: 'Inicio', to: '/' },
  { label: 'Vender', to: '/vender' },
  { label: 'Registrar almacén' },
]

export const BUSINESS_TYPE_OPTIONS: { value: BusinessType; label: string }[] = [
  { value: 'PARTS', label: 'Repuestos' },
  { value: 'SERVICES', label: 'Servicios (taller)' },
  { value: 'BOTH', label: 'Repuestos y servicios' },
]
export const parseBusinessType = (value: string): BusinessType =>
  BUSINESS_TYPE_OPTIONS.find((option) => option.value === value)?.value ?? 'PARTS'

export const storeId = (field: string) => `almacen-${field}`
export const documentId = (key: SellerDocumentKey) => `documento-${key}`

/** Errores de negocio del backend que corresponden a un campo concreto. */
export const ACCOUNT_FIELD_BY_CODE: Record<string, string> = {
  EMAIL_ALREADY_EXISTS: 'email',
  IDENTIFICATION_ALREADY_EXISTS: 'identification',
}

/** `StoreApplications.requireNoOpenApplication` (409): ya hay una solicitud en curso. */
export const OPEN_APPLICATION_CODE = 'SELLER_APPLICATION_ALREADY_EXISTS'

export const STATUS_LABEL: Record<StoreApplicationStatus, string> = {
  PENDING_REVIEW: 'En revisión',
  CONFIGURATION_PENDING: 'Aprobada: falta configurar el almacén',
  ACTIVE: 'Almacén activo',
  REJECTED: 'No aprobada',
}
