/**
 * Modelo del portal del almacén. Transcrito de los records del backend:
 * `storesuite/{store,subscription,dashboard,products,orders,branches,staff}` y
 * `core/{billing,catalog,order,organization}`; suscripción según plan §4.6
 * (`docs/architecture/2026-10-14-mvp-saas-vendedores-plan.md`). Las fechas son
 * `LocalDateTime` ISO sin zona (hora de Bogotá, ADR 0002). El cliente solo muestra
 * lo que el servidor devuelve: no decide permisos, precios, stock ni pagos.
 */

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

// ------------------------------------------------------------ suscripción

/** `PlanResponse`. `max*: null` = ilimitado. */
export interface Plan {
  id: string
  code: string
  name: string
  description: string | null
  monthlyPriceCop: number
  currency: 'COP'
  features: string[]
  recommended: boolean
  enabled: boolean
  maxBranches: number | null
  maxProducts: number | null
  maxUsers: number | null
  capabilities: string[]
}

export interface UsageItem {
  used: number
  limit: number | null
}

/** `GET /stores/{id}/subscription` (plan §4.6). */
export interface Subscription {
  storeId: string
  status: SubscriptionStatus
  plan: Plan
  selectedPlan: Plan | null
  trialStartsAt: string | null
  trialEndsAt: string | null
  paidThrough: string | null
  validThrough: string | null
  daysRemaining: number | null
  usage: Record<'branches' | 'products' | 'users', UsageItem>
  capabilities: string[]
  paymentMode: 'SIMULATED' | 'WOMPI' | 'NONE'
  canManage: boolean
  planChangeAllowed: boolean
}

export interface SubscriptionPayment {
  id: string
  reference: string
  provider: 'SIMULATED' | 'WOMPI'
  planCode: string
  planName: string
  months: number
  amountCop: number
  currency: 'COP'
  status: string
  createdAt: string
  paidAt: string | null
  periodStartsAt: string | null
  periodEndsAt: string | null
}

/** `POST /stores/{id}/subscription/simulated-payments`. */
export interface SimulatedPaymentInput {
  planId: string
  months: number
  simulatedOutcome: 'APPROVED' | 'REJECTED'
  clientRequestId: string
}

export interface SimulatedPaymentResult {
  payment: SubscriptionPayment
  subscription: Subscription
}

/** `POST /stores/{id}/subscription/checkout` (Wompi, `CheckoutRequest` / `CheckoutResponse`). */
export interface CheckoutInput {
  planId: string
  months: number
}

export interface CheckoutResult {
  reference: string
  checkoutUrl: string
  amountInCents: number
  currency: string
  prepaidMonths: number
}

// -------------------------------------------------------------- dashboard

export interface SalesSummary {
  ordersThisMonth: number
  revenueThisMonth: number
  pendingOrders: number
  preparingOrders: number
}

/** `GET /stores/{id}/dashboard` (`DashboardResponse`). Los tres últimos campos son aditivos (plan §4.3). */
export interface Dashboard {
  storeId: string
  storeName: string
  storeStatus: string
  plan: Plan
  selectedPlan: Plan | null
  setupRequired: boolean
  subscriptionExpired: boolean
  trialEndsAt: string | null
  paidThrough: string | null
  maxBranches: number | null
  maxProducts: number | null
  maxUsers: number | null
  capabilities: string[]
  usage: { branches: number; products: number; users: number }
  sales: SalesSummary
  subscriptionStatus?: SubscriptionStatus
  daysRemaining?: number | null
  inventory?: { listings: number; outOfStock: number; lowStock: number }
  /** Sucursal a la que corresponden `sales` e `inventory` (`null` = todo el almacén). Plan, uso y suscripción son siempre del almacén. */
  branchId?: string | null
}

// -------------------------------------------------------------- productos

export interface ProductImage {
  id: string
  /** Original. */
  url: string
  /** Variante de 400 px (listados pequeños). */
  thumbUrl: string
  /** Variante de 800 px (tarjetas). */
  cardUrl: string
  isMain: boolean
  displayOrder: number
  createdAt: string
}

/** Elemento del catálogo de vehículos en cascada (`GET /marketplace/vehicles/...`). */
export interface VehicleMake {
  id: string
  name: string
}
export interface VehicleModel {
  id: string
  name: string
}
export interface VehicleVersion {
  id: string
  label: string
}

/** Regla de entrada: nivel ausente = «todos»; `versionId` exige `modelId`. */
export interface VehicleRuleInput {
  makeId: string
  modelId?: string
  versionId?: string
}

/** `VehicleRuleResponse`: la regla con nombres legibles; los niveles «todos» vienen en `null`. */
export interface VehicleRule {
  makeId: string
  makeName: string
  modelId: string | null
  modelName: string | null
  versionId: string | null
  versionLabel: string | null
}

/** Detalle de `VEHICLE_RULE_INVALID` (400): `index` es la posición en `vehicleRules`. */
export interface VehicleRuleErrorDetail {
  index: number
  field: string
  code: string
  message: string
}

/** Detalle de `PRODUCT_NOT_PUBLISHABLE` (409): qué falta para publicar. */
export type PublishBlockerCode = 'NO_IMAGES' | 'NO_VEHICLES' | 'MANUFACTURER_INVALID' | 'SUBSCRIPTION_INACTIVE'
export interface PublishBlocker {
  code: PublishBlockerCode
  message: string
}

/** Códigos de error de producto que las pantallas distinguen (`ApiError.code`). */
export type ProductErrorCode =
  | 'VEHICLE_RULE_INVALID'
  | 'PRODUCT_NOT_PUBLISHABLE'
  | 'MANUFACTURER_SIMILAR'
  | 'MANUFACTURER_PENDING_LIMIT'
  | 'MANUFACTURER_NAME_UNAVAILABLE'

/** `ProductResponse`: una fila por (producto, sucursal). */
export interface ProductRow {
  id: string
  storeId: string
  branchId: string
  branchName: string
  name: string
  sku: string | null
  partNumber: string | null
  description: string
  price: number
  effectivePrice: number
  discountAmount: number
  appliedPromotionName: string | null
  quantity: number
  manufacturerId: string
  /** Visible aunque el fabricante esté pendiente de aprobación. */
  manufacturerName: string
  manufacturerApproved: boolean
  categoryId: string
  state: 'ACTIVE' | 'INACTIVE'
  attributes: Record<string, unknown>
  /** No depende del vehículo: aparece en cualquier búsqueda por vehículo y no lleva reglas. */
  universal: boolean
  vehicleRules: VehicleRule[]
  images: ProductImage[]
  /** Umbral de stock bajo del listado si el servidor lo envía; sin él se usa `DEFAULT_MIN_STOCK`. */
  minStock?: number | null
}

/** Umbral de stock bajo cuando el listado no tiene uno propio (igual que el servidor). */
export const DEFAULT_MIN_STOCK = 3

/** Listado inicial del alta multi-sucursal: sin `price`, toma el precio general del producto. */
export interface ProductListingInput {
  branchId: string
  quantity: number
  price?: number
}

/** `ProductListingRequest` de `POST …/products/{productId}/listings`. */
export interface ProductListingAddInput {
  branchId: string
  price: number
  stock: number
}

export type ProductBulkAction = 'PUBLISH' | 'UNPUBLISH' | 'DELETE' | 'PRICE'
export type ProductBulkPriceMode = 'PERCENT' | 'AMOUNT'

/**
 * `POST /stores/{id}/products/bulk` (1 a 500 productos). `PRICE` exige `branchId`, `priceMode` y `value`:
 * `PERCENT` es una variación con signo (-90 a +500; negativo baja) y `AMOUNT` es el nuevo precio absoluto
 * en pesos (> 0). Atómico: 404 `LISTING_NOT_FOUND` si algún producto no está en la sucursal,
 * 400 `INVALID_PRICE_VALUE` / `INVALID_PRICE` si el valor o el precio resultante no es válido.
 */
export interface ProductBulkInput {
  productIds: string[]
  action: ProductBulkAction
  branchId?: string
  priceMode?: ProductBulkPriceMode
  value?: number
}

/** Resultado de la acción masiva: `skipped` lista los productos que no se tocaron y por qué. */
export interface ProductBulkResult {
  affected: number
  skipped: { productId: string; code: string }[]
}

/** `ProductOptionsResponse` (`GET /marketplace/product-options`, público). */
export interface ProductOptions {
  manufacturers: { id: string; name: string }[]
  categories: { id: string; code: string }[]
}

/** `StoreManufacturerResponse`: fabricante aprobado o pendiente de revisión propio del almacén. */
export interface StoreManufacturer {
  id: string
  name: string
  approved: boolean
}

/** `ManufacturerSearchResult`: coincidencia aproximada, `similarity` entre 0 y 1. */
export interface ManufacturerMatch extends StoreManufacturer {
  similarity: number
}

/** `StoreManufacturerRequest`. */
export interface ManufacturerCreateInput {
  name: string
  /** `true` cuando el usuario confirma que no es ninguno de los parecidos. */
  confirmNew?: boolean
}

/**
 * Parte `data` de `POST /stores/{id}/products` (multipart). Exactamente uno de `manufacturerId` /
 * `newManufacturerName`. Las imágenes viajan aparte (`images`, orden = orden de galería).
 */
export interface ProductCreateInput {
  /** Alta en una sucursal: `branchId` + `quantity`. Para varias, usa `listings` (uno u otro). */
  branchId?: string
  name: string
  sku?: string
  partNumber?: string
  description: string
  price: number
  quantity?: number
  /** Una entrada por sucursal, sin repetir (1 a número de sucursales). */
  listings?: ProductListingInput[]
  categoryId: string
  manufacturerId?: string
  newManufacturerName?: string
  /** `true` cuando el usuario confirmó que el fabricante nuevo no es ninguno de los parecidos. */
  confirmNewManufacturer?: boolean
  /** Con `universal: true` no se envían reglas (400 `VALIDATION_ERROR` si llegan). */
  universal: boolean
  vehicleRules: VehicleRuleInput[]
  attributes?: Record<string, unknown>
  /** Posición en `images` de la imagen principal. */
  mainImageIndex?: number
  /** Crear y publicar en la misma petición. */
  publish: boolean
}

/** Parte `data` de `PATCH …/products/{productId}` (multipart): solo los campos presentes cambian. */
export interface ProductUpdateInput {
  name?: string
  sku?: string
  partNumber?: string
  description?: string
  price?: number
  quantity?: number
  categoryId?: string
  manufacturerId?: string
  newManufacturerName?: string
  confirmNewManufacturer?: boolean
  /** Pasar a `true` borra las reglas del servidor. */
  universal?: boolean
  /** Reemplaza el conjunto completo de reglas. */
  vehicleRules?: VehicleRuleInput[]
  attributes?: Record<string, unknown>
  publish?: boolean
  removeImageIds?: string[]
  /** Ids existentes y `new:<i>` (índice en `newImages`), en el orden final de la galería. */
  imageOrder?: string[]
  /** Id existente o `new:<i>`. */
  mainImage?: string
}

// ---------------------------------------------------------------- pedidos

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

// ------------------------------------------------------------- sucursales

export interface BranchLocation {
  id?: string
  addressLine: string
  addressComplement: string | null
  city: string
  department: string
  country: string | null
  postalCode: string | null
  latitude: number | null
  longitude: number | null
  /** El punto salió de la dirección y no se ajustó en el mapa. */
  approximate?: boolean
}

/** `BranchResponse`. */
export interface Branch {
  id: string
  storeId: string
  name: string
  numberPhone: string
  state: string
  location: BranchLocation | null
  /** Horario semanal `{mon: [["08:00","18:00"]], …, notes}`; ausente o vacío = sin horario publicado. */
  openingHours?: Record<string, unknown> | null
}

/** `BranchCreateRequest` / `BranchUpdateRequest` (en la edición, los campos son opcionales). */
export interface BranchInput {
  name: string
  numberPhone: string
  location: {
    addressLine: string
    addressComplement?: string
    city: string
    department: string
    country?: string
    postalCode?: string
    /** Obligatorias al crear; al editar, si faltan y la dirección no cambió, el servidor conserva las anteriores. */
    latitude?: number
    longitude?: number
    approximate?: boolean
  }
  /** Al crear, omitido = sin horario. Al editar, `{}` borra el horario y omitido lo conserva. */
  openingHours?: Record<string, unknown>
}

// ----------------------------------------------------------------- equipo

/** Roles predefinidos (`core/organization/StaffRoles`). `OWNER` no se puede asignar. */
export type StaffRoleCode = 'OWNER' | 'ADMIN' | 'SALES' | 'INVENTORY' | 'SUPPORT' | 'MARKETING' | 'WORKSHOP' | 'VIEWER'

export interface StaffMember {
  id: string
  name: string
  surname: string
  email: string
  /** `ACTIVE` o `INACTIVE`. */
  status: string
  roleNames: string[]
  permissionCodes: string[]
  /** Rol predefinido; `null` si tiene un rol heredado a medida. */
  roleCode: StaffRoleCode | null
  owner: boolean
  /** S7: sucursales asignadas (solo cuentan si no es `storeWide`). */
  branchIds?: string[]
  /** S7: Dueño o Administrador, ve todas las sucursales. */
  storeWide?: boolean
}

export interface StaffInvitation {
  id: string
  email: string
  roleCode: StaffRoleCode | null
  roleName: string
  permissionCodes: string[]
  expiresAt: string
  expired: boolean
  createdAt: string
}

/** `GET /stores/{id}/staff` (`StaffResponse`). */
export interface Staff {
  storeId: string
  members: StaffMember[]
  invitations: StaffInvitation[]
}

/** `GET /stores/{id}/staff/roles` (`StaffRoleResponse`). */
export interface StaffRole {
  code: StaffRoleCode
  name: string
  description: string
  permissionCodes: string[]
}

/** `StaffInviteRequest`. */
export interface StaffInviteInput {
  email: string
  roleCode: StaffRoleCode
}

/** `GET /staff-invitations/preview` (`StaffResponse.InvitationPreview`). */
export interface StaffInvitationPreview {
  storeId: string
  storeName: string
  email: string
  roleCode: StaffRoleCode | null
  roleName: string
  permissionCodes: string[]
  accountCreationRequired: boolean
  expiresAt: string
}

/** `InvitationAcceptRequest.AccountDetails`: solo si el correo aún no tiene cuenta. */
export interface StaffInvitationAccount {
  name: string
  surname: string
  identification: string
  dateBirth: string
  numberPhone: string
  password: string
}

/** `StaffResponse.Accepted`. */
export interface StaffInvitationAccepted {
  storeId: string
  storeName: string
  email: string
  roleName: string
}

// ------------------------------------------------------------ ventas (analítica)

/** Rangos de días que ofrece la pantalla «Ventas». */
export type SalesRange = 7 | 30 | 90

export interface SalesDailyPoint {
  /** `YYYY-MM-DD` (día local). */
  date: string
  revenue: number
  orders: number
  averageTicket: number
}

/** Pedido que cae en una celda del mapa de calor. */
export interface SalesHeatOrder {
  saleId: string
  orderNumber: number
  createdAt: string
  total: number
  status: OrderStatus
  customerName: string | null
}

/** Celda no vacía del mapa de calor. `day`: 0 = lunes … 6 = domingo; `hour`: 0-23. */
export interface SalesHeatCell {
  day: number
  hour: number
  orders: SalesHeatOrder[]
}

export type SalesFunnelStage = 'RECEIVED' | 'PAID' | 'SHIPPED' | 'DELIVERED'

export type SalesEventKind = 'ORDER' | 'PAYMENT' | 'LOW_STOCK'

export interface SalesEvent {
  id: string
  kind: SalesEventKind
  /** ISO de cuando ocurrió. */
  at: string
  title: string
  detail: string
  /** Ruta relativa a `/portal/:storeId/` (p. ej. `pedidos/{saleId}`), si el evento tiene destino. */
  to?: string
}

/**
 * Analítica de ventas de un rango. Contrato del endpoint recomendado
 * `GET /stores/{id}/analytics/sales?days=7|30|90` (permiso `ORDER_READ`): HOY NO EXISTE en el
 * backend y el servicio HTTP la calcula a partir de `GET /orders` y `GET /products`.
 */
export interface SalesAnalytics {
  range: SalesRange
  generatedAt: string
  totals: { revenue: number; orders: number; averageTicket: number; delivered: number }
  /** Periodo inmediatamente anterior de la misma duración, para comparar. */
  previous: { revenue: number; orders: number; averageTicket: number }
  daily: SalesDailyPoint[]
  heatmap: SalesHeatCell[]
  /** Embudo acumulado: cada etapa cuenta los pedidos que la alcanzaron (sin cancelados/rechazados). */
  funnel: { stage: SalesFunnelStage; count: number }[]
  cancelled: number
}

// ------------------------------------------------------------ inventario

/** `PageResponse`: páginas desde 1. */
export interface Page<T> {
  items: T[]
  page: number
  size: number
  total: number
  totalPages: number
}

/** `MovementReasonResponse`: solo motivos ajustables. `direction` limita el sentido del ajuste. */
export interface MovementReason {
  code: string
  label: string
  direction: 'IN' | 'OUT' | 'ANY'
}

export type AdjustmentMode = 'SET' | 'DELTA'

/**
 * `POST /stores/{id}/inventory/adjustments` (permiso `INVENTORY_ADJUST`). `SET`: `quantity` es el nuevo stock (>= 0).
 * `DELTA`: se suma o resta (distinto de 0). Errores: 400 `REASON_DIRECTION`, `INVALID_REASON`, `INVALID_QUANTITY`,
 * `NO_CHANGES`; 404 `LISTING_NOT_FOUND`; 409 `INSUFFICIENT_STOCK`.
 */
export interface StockAdjustmentInput {
  branchId: string
  productId: string
  mode: AdjustmentMode
  quantity: number
  reasonCode: string
  notes?: string
}

/** `MovementResponse`. `actorName` es nulo si el actor ya no existe o fue el sistema. */
export interface StockMovement {
  id: string
  occurredAt: string
  branchId: string
  branchName: string
  productId: string
  productName: string
  sku: string | null
  movementType: 'IN' | 'OUT'
  quantity: number
  previousStock: number
  newStock: number
  reasonCode: string
  reasonLabel: string
  actorName: string | null
  referenceType: string | null
  referenceId: string | null
  notes: string | null
}

/** `GET /inventory/movements`: `from` y `to` en ISO 8601 con zona; `page` desde 1, `size` hasta 100. */
export interface MovementQuery {
  branchId?: string
  productId?: string
  reasonCode?: string
  from?: string
  to?: string
  page: number
  size: number
}

/** `LowStockResponse`: `minStock` ya es el umbral efectivo (3 si el listado no tiene uno propio). */
export interface LowStockItem {
  productId: string
  productName: string
  sku: string | null
  branchId: string
  branchName: string
  stock: number
  minStock: number
}

export type TransferMode = 'ALL' | 'ITEMS'

/**
 * `POST /stores/{id}/inventory/transfers` (permiso `INVENTORY_TRANSFER`). `ALL` no lleva `items`; `ITEMS` lleva 1 a 500
 * productos sin repetir. `idempotencyKey` (letras, números y `. _ : -`, hasta 120): una por intento, repetida devuelve
 * la transferencia ya hecha.
 */
export interface TransferInput {
  fromBranchId: string
  toBranchId: string
  mode: TransferMode
  items?: { productId: string; quantity: number }[]
  notes?: string
  idempotencyKey: string
}

/** `TransferResponse.Item`: `fromStock` / `toStock` son las existencias tras transferir. */
export interface StockTransferItem {
  productId: string
  productName: string
  quantity: number
  fromStock: number
  toStock: number
}

/** `TransferSummary`: fila del historial. */
export interface StockTransferSummary {
  id: string
  fromBranchId: string
  fromBranchName: string
  toBranchId: string
  toBranchName: string
  mode: TransferMode
  totalUnits: number
  itemCount: number
  notes: string | null
  actorName: string | null
  createdAt: string
}

/** `TransferResponse`. */
export interface StockTransfer extends StockTransferSummary {
  items: StockTransferItem[]
}

/** Fila con error de la importación CSV (`line` es la línea del archivo). */
export interface CsvImportError {
  line: number
  code: string
  message: string
}

/**
 * `POST /inventory/import?dryRun=`. `updated`: filas con algún cambio (las que se aplicarían en la simulación).
 * Con errores y `dryRun=false` no se aplica nada.
 */
export interface CsvImportResult {
  rows: number
  updated: number
  errors: CsvImportError[]
}

/** Archivo descargado del servidor. */
export interface DownloadedFile {
  blob: Blob
  filename: string
}
