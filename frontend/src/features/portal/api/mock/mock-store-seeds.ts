import { PLACEHOLDER_IMAGES } from '@/lib/images'
import type { Branch, MyStore, OrderDetail, OrderItem, OrderStatus, Plan, ProductRow, StaffInvitation, StaffMember, StorePermission, StoreProfile, SubscriptionPayment } from '../types'
import { MOCK_OPTIONS, mockRuleFor } from './mock-catalog'
import { isoFromNow } from './mock-time'

// ------------------------------------------------------------------ tiendas

export interface MockStore {
  summary: Omit<MyStore, 'subscription'>
  permissions: StorePermission[]
  profile: StoreProfile
  plan: Plan
  selectedPlan: Plan | null
  trialStartsAt: string | null
  trialEndsAt: string | null
  paidThrough: string | null
  payments: SubscriptionPayment[]
  products: ProductRow[]
  orders: OrderDetail[]
  branches: Branch[]
  members: StaffMember[]
  invitations: StaffInvitation[]
}

export const STORE_A = '6f1c2a3e-0000-4000-8000-000000000001'
export const STORE_B = '6f1c2a3e-0000-4000-8000-000000000002'
export const STORE_C = '6f1c2a3e-0000-4000-8000-000000000003'

export const ALL_PERMISSIONS: StorePermission[] = [
  'STORE_READ',
  'STORE_UPDATE',
  'BRANCH_READ',
  'BRANCH_CREATE',
  'BRANCH_UPDATE',
  'BRANCH_DELETE',
  'PRODUCT_READ',
  'PRODUCT_CREATE',
  'PRODUCT_UPDATE',
  'PRODUCT_PUBLISH',
  'PRODUCT_DELETE',
  'PRODUCT_IMAGE_MANAGE',
  'INVENTORY_ADJUST',
  'INVENTORY_TRANSFER',
  'PROMOTION_READ',
  'PROMOTION_CREATE',
  'PROMOTION_UPDATE',
  'PROMOTION_DELETE',
  'ALERT_MANAGE',
  'ORDER_READ',
  'ANALYTICS_READ',
  'ORDER_UPDATE',
  'SHIPMENT_UPDATE',
  'COLLABORATOR_READ',
  'COLLABORATOR_MANAGE',
  'BOOKING_READ',
  'BOOKING_MANAGE',
  'QUESTION_ANSWER',
  'REVIEW_REPLY',
  'SERVICE_MANAGE',
  'AD_MANAGE',
]

export const BRANCH_A = 'b1000000-0000-4000-8000-00000000000a'
export const BRANCH_B = 'b1000000-0000-4000-8000-00000000000b'

export function branch(id: string, storeId: string, name: string, phone: string, address: string, city: string, department: string): Branch {
  return {
    id,
    storeId,
    name,
    numberPhone: phone,
    state: 'ACTIVE',
    location: {
      id: `loc-${id}`,
      addressLine: address,
      addressComplement: null,
      city,
      department,
      country: 'Colombia',
      postalCode: null,
      latitude: null,
      longitude: null,
      approximate: false,
    },
    openingHours: null,
    whatsapp: null,
  }
}

interface ProductSeed {
  name: string
  sku: string
  ref: string
  price: number
  qty: number
  man: string
  cat: string
  fits: string[]
  universal?: boolean
  state?: 'ACTIVE' | 'INACTIVE'
  discount?: number
  withImage?: boolean
}

export function product(storeId: string, branchId: string, branchName: string, index: number, seed: ProductSeed): ProductRow {
  const discount = seed.discount ?? 0
  return {
    id: `d0000000-0000-4000-8000-${String(storeId.endsWith('1') ? 100 + index : 200 + index).padStart(12, '0')}`,
    storeId,
    branchId,
    branchName,
    name: seed.name,
    sku: seed.sku,
    partNumber: seed.ref,
    description: `${seed.name}, referencia ${seed.ref}. Verifica la compatibilidad con tu vehículo antes de instalar.`,
    price: seed.price,
    effectivePrice: seed.price - discount,
    discountAmount: discount,
    appliedPromotionName: discount ? 'Semana del mecánico' : null,
    appliedPromotionId: null,
    appliedPromotionAudience: null,
    photoCredit: null,
    rating: null,
    reviewCount: 0,
    quantity: seed.qty,
    manufacturerId: seed.man,
    categoryId: seed.cat,
    state: seed.state ?? 'ACTIVE',
    attributes: {},
    manufacturerName: MOCK_OPTIONS.manufacturers.find((item) => item.id === seed.man)?.name ?? '',
    manufacturerApproved: true,
    universal: seed.universal ?? false,
    vehicleRules: seed.universal ? [] : seed.fits.map(mockRuleFor),
    images: seed.withImage
      ? [
          {
            id: `img-${index}`,
            url: PLACEHOLDER_IMAGES.product,
            thumbUrl: PLACEHOLDER_IMAGES.product,
            cardUrl: PLACEHOLDER_IMAGES.product,
            isMain: true,
            displayOrder: 0,
            createdAt: isoFromNow(-20),
          },
        ]
      : [],
  }
}

export const SEEDS_A: ProductSeed[] = [
  { name: 'Pastillas de freno delanteras', sku: 'PF-001', ref: 'D1234', price: 85000, qty: 14, man: 'man-brembo', cat: 'cat-frenos', fits: ['md-spark', 'md-sail'], withImage: true },
  { name: 'Disco de freno ventilado', sku: 'DF-014', ref: 'BD-5521', price: 142000, qty: 6, man: 'man-brembo', cat: 'cat-frenos', fits: ['md-logan', 'md-sandero'] },
  { name: 'Amortiguador delantero derecho', sku: 'AM-203', ref: 'G8112', price: 178000, qty: 2, man: 'man-monroe', cat: 'cat-suspension', fits: ['md-mazda3'], withImage: true },
  { name: 'Kit de distribución con bomba de agua', sku: 'KD-077', ref: 'K015607', price: 389000, qty: 4, man: 'man-gates', cat: 'cat-motor', fits: ['md-logan', 'md-sandero', 'md-duster'], discount: 20000 },
  { name: 'Bujía de iridio (juego x4)', sku: 'BJ-310', ref: 'ILKR7B11', price: 168000, qty: 0, man: 'man-ngk', cat: 'cat-electrico', fits: ['md-mazda2', 'md-swift'] },
  { name: 'Filtro de aceite', sku: 'FA-008', ref: 'W712/95', price: 28500, qty: 48, man: 'man-mann', cat: 'cat-filtros', fits: ['md-spark', 'md-picanto', 'md-rio'], withImage: true },
  { name: 'Filtro de aire', sku: 'FA-009', ref: 'C2774', price: 39900, qty: 22, man: 'man-mann', cat: 'cat-filtros', fits: ['md-sail'] },
  { name: 'Kit de embrague completo', sku: 'KE-120', ref: '620 3098 00', price: 465000, qty: 3, man: 'man-sachs', cat: 'cat-embrague', fits: ['md-hilux'] },
  { name: 'Rótula inferior', sku: 'RT-045', ref: 'K80301', price: 74000, qty: 9, man: 'man-monroe', cat: 'cat-suspension', fits: ['md-march', 'md-rio'], state: 'INACTIVE' },
  { name: 'Aceite de motor 10W-40 (galón)', sku: 'AC-040', ref: '10W40-GL', price: 96000, qty: 30, man: 'man-mann', cat: 'cat-motor', fits: [], universal: true, withImage: true },
  { name: 'Bandas de freno traseras', sku: 'BF-052', ref: 'BF-0312', price: 52000, qty: 11, man: 'man-incolbestos', cat: 'cat-frenos', fits: ['mk-kia'] },
]

export const SEEDS_B: ProductSeed[] = [
  { name: 'Amortiguador trasero', sku: 'AT-11', ref: 'MN-3340', price: 210000, qty: 5, man: 'man-monroe', cat: 'cat-suspension', fits: ['md-duster'] },
  { name: 'Pastillas de freno traseras', sku: 'PT-12', ref: 'D2231', price: 76000, qty: 1, man: 'man-brembo', cat: 'cat-frenos', fits: ['md-sandero'] },
  { name: 'Terminal de dirección', sku: 'TD-13', ref: 'TD-904', price: 58000, qty: 0, man: 'man-monroe', cat: 'cat-suspension', fits: ['md-logan'] },
]

export function lineItems(products: ProductRow[], picks: [number, number][]): OrderItem[] {
  return picks.flatMap(([index, units]) => {
    const row = products[index]
    return row
      ? [
          {
            inventoryId: `inv-${row.id}`,
            productId: row.id,
            productName: row.name,
            partNumber: row.partNumber,
            units,
            unitPrice: row.effectivePrice,
          },
        ]
      : []
  })
}

export function order(
  number: number,
  branchRow: Branch,
  products: ProductRow[],
  picks: [number, number][],
  status: OrderStatus,
  daysAgo: number,
  customer: string,
  city: string,
  department: string,
  address: string,
  options: { shipment?: OrderDetail['shipment']; paymentStatus?: string } = {},
): OrderDetail {
  const items = lineItems(products, picks)
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.units, 0)
  const shippingCost = 12000
  return {
    saleId: `5a1e0000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    orderId: `0d000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    orderNumber: 10200 + number,
    branchId: branchRow.id,
    branchName: branchRow.name,
    status,
    subtotal,
    shippingCost,
    total: subtotal + shippingCost,
    createdAt: isoFromNow(-daysAgo, 15),
    customerName: customer,
    paymentStatus: options.paymentStatus ?? 'APPROVED',
    paymentMethod: 'Wompi (tarjeta)',
    shipment: options.shipment ?? null,
    items,
    deliveryAddress: { addressLine: address, addressComplement: null, city, department, country: 'Colombia', postalCode: null },
    invoice: null,
  }
}

export function shipment(status: NonNullable<OrderDetail['shipment']>['status'], carrier: string, tracking: string): NonNullable<OrderDetail['shipment']> {
  const events: { status: string; notes: string | null; occurredAt: string }[] = [
    { status: 'PREPARING', notes: 'Envío registrado', occurredAt: isoFromNow(-3, 9) },
  ]
  if (status !== 'PREPARING') events.push({ status: 'DISPATCHED', notes: null, occurredAt: isoFromNow(-2, 11) })
  if (status === 'DELIVERED') events.push({ status: 'DELIVERED', notes: 'Recibido por el cliente', occurredAt: isoFromNow(-1, 16) })
  return {
    id: `sh-${tracking}`,
    carrier,
    trackingNumber: tracking,
    status,
    shippedAt: status === 'PREPARING' ? null : isoFromNow(-2, 11),
    deliveredAt: status === 'DELIVERED' ? isoFromNow(-1, 16) : null,
    events,
  }
}
