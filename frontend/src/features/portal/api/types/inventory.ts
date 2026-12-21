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
