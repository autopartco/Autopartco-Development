import { ApiError } from '@/lib/api'
import type { MovementReason, Page, ProductRow, StockMovement, StockTransfer, StockTransferSummary } from '../types'
import { type MockStore, newId } from './mock-state'

export const REASONS: (MovementReason & { label: string })[] = [
  { code: 'COUNT_ADJUSTMENT', label: 'Conteo físico', direction: 'ANY' },
  { code: 'MANUAL_CORRECTION', label: 'Corrección manual', direction: 'ANY' },
  { code: 'DAMAGE', label: 'Producto dañado', direction: 'OUT' },
  { code: 'LOSS_THEFT', label: 'Pérdida o robo', direction: 'OUT' },
  { code: 'OBSOLESCENCE', label: 'Obsolescencia', direction: 'OUT' },
]

export const REASON_LABEL: Record<string, string> = {
  ...Object.fromEntries(REASONS.map((reason) => [reason.code, reason.label])),
  TRANSFER_OUT: 'Transferencia (salida)',
  TRANSFER_IN: 'Transferencia (entrada)',
  CSV_IMPORT: 'Importación CSV',
}

export const DEFAULT_MIN_STOCK = 3
export const MAX_TRANSFER_ITEMS = 500
export const MAX_ALL_ITEMS = 10_000
export const CSV_MAX_BYTES = 2 * 1024 * 1024
export const CSV_MAX_ROWS = 5_000

export const movementsByStore = new Map<string, StockMovement[]>()
export const transfersByStore = new Map<string, StockTransfer[]>()
/** `storeId:clave` -> id de la transferencia ya hecha (idempotencia). */
export const transferKeys = new Map<string, string>()

export const movementsOf = (storeId: string) => movementsByStore.get(storeId) ?? movementsByStore.set(storeId, []).get(storeId) ?? []
export const transfersOf = (storeId: string) => transfersByStore.get(storeId) ?? transfersByStore.set(storeId, []).get(storeId) ?? []

export function bad(code: string, message: string, details?: unknown): ApiError {
  return new ApiError(message, { status: 400, code, details })
}

export function notFound(code: string, message: string, details?: unknown): ApiError {
  return new ApiError(message, { status: 404, code, details })
}

export function conflict(code: string, message: string, details?: unknown): ApiError {
  return new ApiError(message, { status: 409, code, details })
}

export const actorOf = (store: MockStore) => {
  const member = store.members[0]
  return member ? `${member.name} ${member.surname}` : null
}

export function activeBranch(store: MockStore, branchId: string) {
  const branch = store.branches.find((candidate) => candidate.id === branchId && candidate.state === 'ACTIVE')
  if (!branch) throw notFound('BRANCH_NOT_FOUND', 'No encontramos esa sucursal activa en tu almacén.')
  return branch
}

export function listing(store: MockStore, branchId: string, productId: string): ProductRow | undefined {
  return store.products.find((row) => row.branchId === branchId && row.id === productId)
}

export function record(
  store: MockStore,
  row: ProductRow,
  previous: number,
  next: number,
  reasonCode: string,
  extra: { referenceType?: string; referenceId?: string; notes?: string | null } = {},
): StockMovement {
  const movement: StockMovement = {
    id: newId('mov'),
    occurredAt: new Date().toISOString(),
    branchId: row.branchId,
    branchName: row.branchName,
    productId: row.id,
    productName: row.name,
    sku: row.sku,
    movementType: next > previous ? 'IN' : 'OUT',
    quantity: Math.abs(next - previous),
    previousStock: previous,
    newStock: next,
    reasonCode,
    reasonLabel: REASON_LABEL[reasonCode] ?? reasonCode,
    actorName: actorOf(store),
    referenceType: extra.referenceType ?? null,
    referenceId: extra.referenceId ?? null,
    notes: extra.notes ?? null,
  }
  movementsOf(store.summary.storeId).push(movement)
  return movement
}

export function paginate<T>(items: T[], page: number, size: number): Page<T> {
  if (!Number.isInteger(page) || page < 1) throw bad('VALIDATION_ERROR', 'La página debe ser mayor o igual a 1.')
  if (!Number.isInteger(size) || size < 1 || size > 100) throw bad('VALIDATION_ERROR', 'El tamaño de página debe estar entre 1 y 100.')
  const start = (page - 1) * size
  return { items: items.slice(start, start + size), page, size, total: items.length, totalPages: Math.ceil(items.length / size) }
}

export function summaryOf(transfer: StockTransfer): StockTransferSummary {
  const { items: _items, ...summary } = transfer
  void _items
  return summary
}
