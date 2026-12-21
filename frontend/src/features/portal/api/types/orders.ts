export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'PREPARING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'REJECTED'
export type ShipmentStatus = 'PREPARING' | 'DISPATCHED' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED'

/** `SaleSummaryResponse`. */
export interface OrderSummary {
  saleId: string
  orderId: string
  orderNumber: number
  branchId: string
  branchName: string
  status: OrderStatus
  subtotal: number
  shippingCost: number
  total: number
  createdAt: string
  customerName: string | null
  paymentStatus: string | null
  shipmentStatus: string | null
  itemCount: number
}

export interface OrderItem {
  inventoryId: string
  productId: string
  productName: string
  partNumber: string | null
  units: number
  unitPrice: number
}

export interface OrderShipment {
  id: string
  carrier: string
  trackingNumber: string
  status: ShipmentStatus
  shippedAt: string | null
  deliveredAt: string | null
  events: { status: string; notes: string | null; occurredAt: string }[]
}

/** `SaleDetailResponse`. */
export interface OrderDetail {
  saleId: string
  orderId: string
  orderNumber: number
  branchId: string
  branchName: string
  status: OrderStatus
  subtotal: number
  shippingCost: number
  total: number
  createdAt: string
  customerName: string | null
  paymentStatus: string | null
  paymentMethod: string | null
  shipment: OrderShipment | null
  items: OrderItem[]
  deliveryAddress: {
    addressLine: string
    addressComplement: string | null
    city: string
    department: string
    country: string | null
    postalCode: string | null
  } | null
  /** Factura en PDF adjunta; `null` si aún no se subió. */
  invoice?: SaleInvoice | null
}

/** `SaleInvoice`. */
export interface SaleInvoice {
  fileName: string
  sizeBytes: number
  uploadedAt: string
}

/** `SaleStatusRequest`: solo estos tres destinos existen en el API. */
export type OrderStatusTarget = 'CONFIRMED' | 'PREPARING' | 'CANCELLED'

/** `ShipmentCreateRequest`. */
export interface ShipmentCreateInput {
  carrier: string
  trackingNumber: string
}

/** `ShipmentStatusRequest`. */
export interface ShipmentStatusInput {
  status: Exclude<ShipmentStatus, 'PREPARING'>
  notes?: string
}
