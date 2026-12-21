import type { FieldErrors } from '@/lib/use-draft-form'
import type { ProductCreateInput, ProductRow, ProductUpdateInput, VehicleRule } from '../../api/types'
import { listingsError, newListingDraft, type ListingDraft } from '../../lib/product-listings'
import { galleryFrom, mainKeyFrom, type GalleryItem } from '../../lib/product-gallery'
import type { StepId } from '../../lib/publish-checklist'

export interface Values {
  name: string
  sku: string
  partNumber: string
  description: string
  categoryId: string
  branchId: string
  /** Solo dígitos: el valor numérico sale de `Number(price)`. */
  price: string
  quantity: string
  manufacturerId: string
  newManufacturerName: string
  confirmNewManufacturer: boolean
  /** Producto que no depende del vehículo. Las reglas escritas se conservan en memoria pero no se envían. */
  universal: boolean
  vehicleRules: VehicleRule[]
  gallery: GalleryItem[]
  mainKey: string
  /** Solo en el alta: sucursales con existencias y precio opcional. En la edición va vacío. */
  listings: ListingDraft[]
}
export type Field = keyof Values

export interface StepDef {
  id: StepId
  label: string
  fields: Field[]
}
export const STEPS: StepDef[] = [
  { id: 'producto', label: 'Producto', fields: ['name', 'manufacturerId', 'categoryId', 'description', 'sku', 'partNumber'] },
  { id: 'vehiculos', label: 'Vehículos', fields: ['vehicleRules'] },
  { id: 'precio', label: 'Precio y stock', fields: ['branchId', 'price', 'quantity', 'listings'] },
  { id: 'imagenes', label: 'Imágenes', fields: ['gallery'] },
  { id: 'revision', label: 'Revisión', fields: [] },
]
export const stepIndex = (id: StepId) => STEPS.findIndex((step) => step.id === id)
export const stepOfField = (field: string): StepId => STEPS.find((step) => (step.fields as string[]).includes(field))?.id ?? 'producto'

export const fieldId = (field: string) => `producto-${field}`
/** El control que recibe el foco cuando un campo tiene error. */
export const focusIdOf = (field: string) => (field === 'gallery' ? `${fieldId('gallery')}-agregar` : field === 'vehicleRules' ? `${fieldId('vehicleRules')}-marca` : fieldId(field))

export function valuesFrom(row: ProductRow | undefined, branchId: string): Values {
  return {
    name: row?.name ?? '',
    sku: row?.sku ?? '',
    partNumber: row?.partNumber ?? '',
    description: row?.description ?? '',
    categoryId: row?.categoryId ?? '',
    branchId: row?.branchId ?? branchId,
    price: row ? String(Math.round(row.price)) : '',
    quantity: row ? String(row.quantity) : '',
    manufacturerId: row?.manufacturerId ?? '',
    newManufacturerName: '',
    confirmNewManufacturer: false,
    universal: row?.universal ?? false,
    vehicleRules: row?.vehicleRules ?? [],
    gallery: row ? galleryFrom(row.images) : [],
    mainKey: row ? mainKeyFrom(row.images) : '',
    listings: row ? [] : [newListingDraft(branchId)],
  }
}

/** Mismas reglas que `ProductCreateRequest` para guardar un borrador; el servidor las vuelve a comprobar. */
export const validatorFor = (mode: 'create' | 'edit') => (values: Values) => validate(values, mode)

export function validate(values: Values, mode: 'create' | 'edit'): FieldErrors {
  const errors: FieldErrors = {}
  if (!values.name.trim()) errors.name = 'Escribe el nombre del producto.'
  else if (values.name.trim().length > 200) errors.name = 'El nombre no puede superar 200 caracteres.'
  if (values.sku.trim().length > 100) errors.sku = 'El SKU no puede superar 100 caracteres.'
  if (values.partNumber.trim().length > 50) errors.partNumber = 'La referencia no puede superar 50 caracteres.'
  if (!values.description.trim()) errors.description = 'Describe el producto para que los compradores lo entiendan.'
  const newName = values.newManufacturerName.trim()
  if (!values.manufacturerId && !newName) errors.manufacturerId = 'Elige el fabricante o agrega uno nuevo.'
  else if (!values.manufacturerId && (newName.length < 2 || newName.length > 100)) errors.manufacturerId = 'El nombre del fabricante debe tener entre 2 y 100 caracteres.'
  if (!values.categoryId) errors.categoryId = 'Elige la categoría.'
  if (!values.price) errors.price = 'Escribe el precio en pesos.'
  else if (Number(values.price) < 1) errors.price = 'El precio debe ser mayor que 0.'
  if (mode === 'create') {
    const listings = listingsError(values.listings)
    if (listings) errors.listings = listings
  } else {
    if (!values.branchId) errors.branchId = 'Elige la sucursal donde está el producto.'
    if (!values.quantity) errors.quantity = 'Escribe cuántas unidades tienes (0 si no hay).'
  }
  return errors
}

/** Campo del formulario al que apunta una clave de error del servidor (`details` por campo). */
export function fieldForServerKey(key: string, mode: 'create' | 'edit'): Field | undefined {
  if (key.startsWith('vehicleRules')) return 'vehicleRules'
  if (key.startsWith('listings') || (mode === 'create' && (key === 'branchId' || key === 'quantity'))) return 'listings'
  if (key === 'newManufacturerName' || key === 'manufacturerId') return 'manufacturerId'
  if (/^(images|newImages|mainImage|mainImageIndex|removeImageIds|imageOrder)/.test(key)) return 'gallery'
  return STEPS.some((step) => (step.fields as string[]).includes(key)) ? (key as Field) : undefined
}

export function readSuggestions(details: unknown): { id: string; name: string }[] {
  if (!Array.isArray(details)) return []
  return details.filter((item): item is { id: string; name: string } => !!item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string')
}

export function readRuleErrors(details: unknown): Record<number, string> {
  if (!Array.isArray(details)) return {}
  const result: Record<number, string> = {}
  for (const item of details) {
    if (item && typeof item === 'object' && typeof item.index === 'number') result[item.index] = typeof item.message === 'string' ? item.message : 'Esta regla no es válida.'
  }
  return result
}

export type Intent = 'draft' | 'publish' | 'unpublish' | 'save'

export type Job =
  | { mode: 'create'; input: ProductCreateInput; files: File[] }
  | { mode: 'edit'; branchId: string; productId: string; input: ProductUpdateInput; files: File[] }
