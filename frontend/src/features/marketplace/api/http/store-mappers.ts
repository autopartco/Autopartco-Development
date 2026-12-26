import { apiAssetUrl } from '@/lib/api'
import type {
  PublicBranchDto,
  ReviewResponseDto,
  ReviewSummaryDto,
  StoreSearchItemDto,
  StoresStripDto,
} from '../dto'
import type {
  OpeningHours,
  Review,
  ReviewSummary,
  ReviewTarget,
  StoreBranch,
  StoreSearchItem,
  StoresStrip,
} from '../types'
import { BUSINESS_TYPES } from './paths'

export function toStoreSearchItem(dto: StoreSearchItemDto): StoreSearchItem {
  return {
    id: dto.id,
    name: dto.name,
    logoUrl: apiAssetUrl(dto.logoUrl) ?? undefined,
    description: dto.description?.trim() || undefined,
    cities: dto.cities ?? [],
    branchCount: dto.branchCount,
    rating: { average: dto.rating?.average ?? null, count: dto.rating?.count ?? 0 },
    businessType: BUSINESS_TYPES.find((type) => type === dto.businessType) ?? 'PARTS',
    publishedProducts: dto.publishedProducts ?? 0,
    activeServices: dto.activeServices ?? 0,
  }
}

export function toStoresStrip(dto: StoresStripDto): StoresStrip {
  return { items: dto.items.map(toStoreSearchItem), total: dto.total }
}

const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

/** Horario del servidor sin confiar en su forma: solo franjas `HH:mm` bien formadas y notas de texto. */
export function toOpeningHours(raw: Record<string, unknown> | null): OpeningHours | undefined {
  if (!raw) return undefined
  const hours: OpeningHours = {}
  for (const day of WEEK_DAYS) {
    const slots = raw[day]
    if (!Array.isArray(slots)) continue
    hours[day] = slots.flatMap((slot): [string, string][] =>
      Array.isArray(slot) && typeof slot[0] === 'string' && typeof slot[1] === 'string' ? [[slot[0], slot[1]]] : [],
    )
  }
  if (typeof raw.notes === 'string' && raw.notes.trim()) hours.notes = raw.notes.trim()
  return Object.keys(hours).length > 0 ? hours : undefined
}

export function toBranch(dto: PublicBranchDto): StoreBranch {
  const hasPoint = typeof dto.latitude === 'number' && typeof dto.longitude === 'number'
  return {
    id: dto.id,
    name: dto.name,
    address: dto.address ?? '',
    city: dto.city ?? undefined,
    department: dto.department ?? undefined,
    point: hasPoint ? { lat: Number(dto.latitude), lng: Number(dto.longitude) } : undefined,
    approximate: hasPoint && dto.approximate === true,
    phone: dto.phone ?? undefined,
    whatsapp: dto.whatsapp ?? undefined,
    openingHours: toOpeningHours(dto.openingHours),
    openNow: dto.openNow ?? undefined,
    serviceIds: dto.serviceIds ?? [],
  }
}

export function toReview(dto: ReviewResponseDto): Review {
  return {
    id: dto.id,
    rating: dto.rating,
    comment: dto.comment ?? undefined,
    aspects: dto.aspects ?? {},
    author: dto.author,
    verified: dto.verified,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    reply: dto.reply ?? undefined,
  }
}

export function toReviewSummary(dto: ReviewSummaryDto): ReviewSummary {
  const stars = (n: number) => dto.distribution?.[String(n)] ?? 0
  return {
    average: dto.average ?? undefined,
    count: dto.count,
    distribution: [stars(1), stars(2), stars(3), stars(4), stars(5)],
    aspects: dto.aspects ?? [],
    highlights: dto.highlights ?? [],
  }
}

/** Base de las rutas de reseñas de un producto o un almacén. */
export function reviewsBase(target: ReviewTarget): string {
  return `/marketplace/${target.type === 'product' ? 'products' : 'stores'}/${encodeURIComponent(target.id)}/reviews`
}
