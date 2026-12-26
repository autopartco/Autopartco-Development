import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/** `PageResponse`: páginas desde 1. (Genérico: el contrato lo emite por cada tipo de fila.) */
export interface Page<T> {
  items: T[]
  page: number
  size: number
  total: number
  totalPages: number
}

/** `MovementReasonResponse`: solo motivos ajustables. `direction` limita el sentido del ajuste. */
export type MovementReason = Omit<Schemas['MovementReasonResponse'], 'direction'> & { direction: 'IN' | 'OUT' | 'ANY' }

export type AdjustmentMode = 'SET' | 'DELTA'

/**
 * `POST /stores/{id}/inventory/adjustments` (permiso `INVENTORY_ADJUST`). `SET`: `quantity` es el nuevo stock (>= 0).
 * `DELTA`: se suma o resta (distinto de 0). Errores: 400 `REASON_DIRECTION`, `INVALID_REASON`, `INVALID_QUANTITY`,
 * `NO_CHANGES`; 404 `LISTING_NOT_FOUND`; 409 `INSUFFICIENT_STOCK`.
 */
export type StockAdjustmentInput = Omit<Schemas['StockAdjustmentRequest'], 'mode'> & { mode: AdjustmentMode }

/** `MovementResponse`. `actorName` es nulo si el actor ya no existe o fue el sistema. */
export type StockMovement = Omit<Schemas['MovementResponse'], 'movementType'> & { movementType: 'IN' | 'OUT' }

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
export type LowStockItem = Schemas['LowStockResponse']

export type TransferMode = 'ALL' | 'ITEMS'

/**
 * `POST /stores/{id}/inventory/transfers` (permiso `INVENTORY_TRANSFER`). `ALL` no lleva `items`; `ITEMS` lleva 1 a 500
 * productos sin repetir. `idempotencyKey` (letras, números y `. _ : -`, hasta 120): una por intento, repetida devuelve
 * la transferencia ya hecha. El cliente siempre la envía.
 */
export type TransferInput = Omit<Schemas['TransferRequest'], 'mode' | 'idempotencyKey'> & {
  mode: TransferMode
  idempotencyKey: string
}

/** `TransferResponse.Item`: `fromStock` / `toStock` son las existencias tras transferir. */
export type StockTransferItem = Schemas['TransferResponseItem']

/** `TransferSummary`: fila del historial. */
export type StockTransferSummary = Omit<Schemas['TransferSummary'], 'mode'> & { mode: TransferMode }

/** `TransferResponse`. */
export type StockTransfer = Omit<Schemas['TransferResponse'], 'mode'> & { mode: TransferMode }

/** Fila con error de la importación CSV (`line` es la línea del archivo). */
export type CsvImportError = Schemas['ImportInventoryCsvRowError']

/**
 * `POST /inventory/import?dryRun=`. `updated`: filas con algún cambio (las que se aplicarían en la simulación).
 * Con errores y `dryRun=false` no se aplica nada.
 */
export type CsvImportResult = Schemas['ImportInventoryCsvResult']

/** Archivo descargado del servidor. */
export interface DownloadedFile {
  blob: Blob
  filename: string
}
