import type { ServiceCategory } from '@/features/marketplace/api/types'
import type { FieldErrors } from '@/lib/use-draft-form'
import type { StoreServiceInput, StoreServiceItem } from '../api/store-services-service'
import { parseAmount, parseCount } from '../lib/forms'

export const FIELDS = ['category', 'name', 'description', 'priceFrom', 'durationMinutes', 'branchIds', 'slotMinutes'] as const
export const fieldId = (field: string) => `servicio-${field}`

export interface Values {
  category: ServiceCategory
  name: string
  description: string
  priceFrom: string
  durationMinutes: string
  branchIds: string[]
  bookingEnabled: boolean
  slotMinutes: string
}

export function valuesOf(service: StoreServiceItem | undefined): Values {
  return {
    category: service?.category ?? 'MECHANICS',
    name: service?.name ?? '',
    description: service?.description ?? '',
    priceFrom: service?.priceFrom != null ? String(service.priceFrom).replace('.', ',') : '',
    durationMinutes: service?.durationMinutes != null ? String(service.durationMinutes) : '',
    branchIds: service?.branchIds ?? [],
    bookingEnabled: service?.bookingEnabled ?? true,
    slotMinutes: String(service?.slotMinutes ?? 60),
  }
}

export function validate(values: Values): FieldErrors {
  const errors: FieldErrors = {}
  if (!values.name.trim()) errors.name = 'Escribe el nombre del servicio.'
  else if (values.name.trim().length > 120) errors.name = 'El nombre no puede superar 120 caracteres.'
  else if (/[<>]/.test(values.name)) errors.name = 'El nombre no puede contener < ni >.'
  if (values.description.length > 1000) errors.description = 'La descripción no puede superar 1000 caracteres.'
  else if (/[<>]/.test(values.description)) errors.description = 'La descripción no puede contener < ni >.'
  if (values.priceFrom.trim()) {
    const price = parseAmount(values.priceFrom)
    if (price === undefined || price < 0) errors.priceFrom = 'Escribe un precio en pesos, por ejemplo 60.000.'
  }
  if (values.durationMinutes.trim()) {
    const minutes = parseCount(values.durationMinutes)
    if (minutes === undefined || minutes < 5 || minutes > 10080) errors.durationMinutes = 'La duración va de 5 a 10.080 minutos.'
  }
  if (values.bookingEnabled && values.branchIds.length === 0) errors.branchIds = 'Elige al menos una sucursal para recibir citas.'
  return errors
}

export function buildInput(values: Values, service: StoreServiceItem | undefined): StoreServiceInput {
  return {
    category: values.category,
    name: values.name.trim(),
    description: values.description.trim() || null,
    priceFrom: values.priceFrom.trim() ? (parseAmount(values.priceFrom) ?? null) : null,
    durationMinutes: values.durationMinutes.trim() ? (parseCount(values.durationMinutes) ?? null) : null,
    branchIds: values.branchIds,
    bookingEnabled: values.bookingEnabled,
    slotMinutes: Number(values.slotMinutes),
    ...(service ? { version: service.version, sortOrder: service.sortOrder, active: service.active } : {}),
  }
}