import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'PREPARING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'REJECTED'
export type ShipmentStatus = 'PREPARING' | 'DISPATCHED' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED'

/** `SaleSummaryResponse` (el contrato tipa `status` como texto; el frontend lo acota a `OrderStatus`). */
export type OrderSummary = Omit<Schemas['SaleSummaryResponse'], 'status'> & { status: OrderStatus }

export type OrderItem = Schemas['SaleDetailResponseItem']

export type OrderShipment = Omit<Schemas['SaleDetailResponseShipment'], 'status'> & { status: ShipmentStatus }

/** `SaleDetailResponse`. `invoice`: factura en PDF adjunta; `null` si aún no se subió. */
export type OrderDetail = Omit<Schemas['SaleDetailResponse'], 'status' | 'shipment'> & {
  status: OrderStatus
  shipment: OrderShipment | null
}

/** `SaleInvoice`. */
export type SaleInvoice = Schemas['SaleInvoice']

/** `SaleStatusRequest`: solo estos tres destinos existen en el API. */
export type OrderStatusTarget = 'CONFIRMED' | 'PREPARING' | 'CANCELLED'

/** `ShipmentCreateRequest`. */
export type ShipmentCreateInput = Schemas['ShipmentCreateRequest']

/** `ShipmentStatusRequest` (el contrato exige `notes`; el frontend lo deja opcional). */
export type ShipmentStatusInput = Omit<Schemas['ShipmentStatusRequest'], 'status' | 'notes'> & {
  status: Exclude<ShipmentStatus, 'PREPARING'>
  notes?: string
}
