import { PLACEHOLDER_IMAGES } from '@/lib/images'
import type { CategoryOptionDto, ProductImageResponseDto, ProductResponseDto, SearchItemDto } from '../dto'
import { humanizeCode } from '../../lib/humanize-code'
import type {
  Category,
  FrequentlyBoughtItem,
  Product,
  ProductImage,
  ProductQuery,
  Specification,
  StoreSummary,
} from '../types'

/** `FrequentlyBoughtController`: `GET /marketplace/products/{id}/frequently-bought` (público, hasta 6). */
export type FrequentlyBoughtDto = Omit<FrequentlyBoughtItem, 'image'> & { image: string | null }

export function toCategory(dto: CategoryOptionDto): Category {
  // TODO(api): CategoryOption solo trae `code`. Falta nombre visible, descripción y conteo de productos publicados.
  return { id: dto.id, slug: dto.code.toLowerCase(), name: humanizeCode(dto.code) }
}

/** Listados usan `cardUrl`/`thumbUrl`; el detalle usa `url`. Si falta una variante se cae a la siguiente. */
export function toImages(images: ProductImageResponseDto[] | null): ProductImage[] {
  if (!images || images.length === 0) {
    return [{ url: PLACEHOLDER_IMAGES.product, thumbUrl: PLACEHOLDER_IMAGES.product, cardUrl: PLACEHOLDER_IMAGES.product }]
  }
  const isMain = (image: ProductImageResponseDto) => (image.isMain ?? image.main ? 1 : 0)
  return images
    .toSorted((a, b) => isMain(b) - isMain(a) || a.displayOrder - b.displayOrder)
    .map((image) => ({
      url: image.url,
      thumbUrl: image.thumbUrl || image.cardUrl || image.url,
      cardUrl: image.cardUrl || image.thumbUrl || image.url,
    }))
}

/** Query string del filtro por vehículo; el servidor valida la jerarquía (400 `VEHICLE_FILTER_INVALID`). */
export function vehicleQuery(query?: Pick<ProductQuery, 'makeId' | 'modelId' | 'versionId'>): string {
  const params = new URLSearchParams()
  if (query?.makeId) params.set('makeId', query.makeId)
  if (query?.modelId) params.set('modelId', query.modelId)
  if (query?.versionId) params.set('versionId', query.versionId)
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export interface Lookups {
  categories: Map<string, Category>
  stores: Map<string, StoreSummary>
}

/** Atributos internos de carga u operación: el servidor ya los filtra; aquí es una segunda defensa (§22.4). */
const HIDDEN_ATTRIBUTES = new Set([
  'stock_origin',
  'originality',
  'fitment_evidence',
  'base_price_cop',
  'vehicle_make',
  'vehicle_model',
  'foto_fuente',
  'demanda_peso',
  'catalog_batch',
  'stock_inicial',
  'unidades_recomendadas',
])

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const counted = (value: string, one: string, many: string) => {
  const count = Number(value)
  return Number.isFinite(count) ? `${count} ${count === 1 ? one : many}` : value
}

/** Etiquetas en español y formato de valor de las claves reales del catálogo. */
const ATTRIBUTE_FORMATS: Record<string, { label: string; format?: (value: string) => string }> = {
  unit: { label: 'Unidad de medida' },
  unidad_venta: { label: 'Unidad de venta' },
  condicion: { label: 'Condición' },
  modalidad_venta: { label: 'Modalidad de venta', format: (value) => capitalize(value.replace(/_/g, ' ').toLowerCase()) },
  preparacion_dias: { label: 'Tiempo de preparación', format: (value) => counted(value, 'día', 'días') },
  garantia_demo_meses: { label: 'Garantía', format: (value) => counted(value, 'mes', 'meses') },
  garantia_meses: { label: 'Garantía', format: (value) => counted(value, 'mes', 'meses') },
  unidades_por_presentacion: { label: 'Unidades por presentación' },
}

export function toSpecifications(attributes: Record<string, unknown> | null | undefined): Specification[] {
  const seen = new Set<string>()
  const result: Specification[] = []
  for (const [key, raw] of Object.entries(attributes ?? {})) {
    if (raw === null || raw === undefined || raw === '' || HIDDEN_ATTRIBUTES.has(key.toLowerCase())) continue
    const known = ATTRIBUTE_FORMATS[key.toLowerCase()]
    const label = known?.label ?? humanizeCode(key)
    // Dos claves de garantía no deben dar dos filas «Garantía».
    if (seen.has(label)) continue
    seen.add(label)
    const text = String(raw)
    result.push({ label, value: known?.format ? known.format(text) : text })
  }
  return result
}

export function toProduct(dto: ProductResponseDto, maps: Lookups): Product {
  const discount = dto.discountAmount && dto.discountAmount > 0 ? dto.discountAmount : undefined
  return {
    id: dto.id,
    listingKey: `${dto.id}:${dto.branchId ?? dto.storeId}`,
    branchId: dto.branchId ?? undefined,
    name: dto.name,
    partNumber: dto.partNumber ?? undefined,
    description: dto.description ?? undefined,
    price: dto.effectivePrice ?? dto.price,
    listPrice: discount ? dto.price : undefined,
    discountAmount: discount,
    promotionName: dto.appliedPromotionName ?? undefined,
    promotionAudience: dto.appliedPromotionAudience ?? undefined,
    images: toImages(dto.images),
    category: dto.categoryId ? maps.categories.get(dto.categoryId) : undefined,
    // La marca sale del propio producto: se ve aunque el fabricante esté pendiente de aprobación.
    brand: dto.manufacturerName
      ? { id: dto.manufacturerId ?? dto.manufacturerName, name: dto.manufacturerName, approved: dto.manufacturerApproved ?? undefined }
      : undefined,
    store: maps.stores.get(dto.storeId) ?? { id: dto.storeId, name: 'Tienda Autopartco' },
    availability:
      dto.quantity === null
        ? undefined
        : {
            status: dto.quantity > 0 ? 'in_stock' : 'out_of_stock',
            quantity: dto.quantity,
            branchName: dto.branchName ?? undefined,
          },
    // Solo con reseñas: sin ellas no hay calificación que mostrar.
    rating: dto.rating != null && (dto.reviewCount ?? 0) > 0 ? dto.rating : undefined,
    reviewCount: dto.reviewCount != null && dto.reviewCount > 0 ? dto.reviewCount : undefined,
    universal: dto.universal === true,
    vehicleRules: dto.universal ? [] : (dto.vehicleRules ?? []),
    specifications: toSpecifications(dto.attributes),
    photoCredit: dto.photoCredit?.trim() || undefined,
  }
}

/** Ítem de búsqueda, inicio y anuncios: producto aplanado con distancia y datos del anuncio. */
export function toSearchItem(item: SearchItemDto, maps: Lookups): Product {
  return {
    ...toProduct(item, maps),
    distanceKm: item.distanceKm ?? undefined,
    sponsored: item.sponsored,
    adImpressionToken: item.adImpressionToken ?? undefined,
  }
}
