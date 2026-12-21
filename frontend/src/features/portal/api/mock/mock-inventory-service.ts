import type { InventoryService } from '../inventory-service'
import { csvFilename } from '../../lib/inventory'
import { getStore, requirePermission, simulateNetwork } from './mock-state'
import { BOM, cell, processCsv } from './mock-inventory-csv'
import {
  CSV_MAX_BYTES,
  DEFAULT_MIN_STOCK,
  REASONS,
  activeBranch,
  bad,
  conflict,
  listing,
  movementsOf,
  notFound,
  paginate,
  record,
  summaryOf,
  transferKeys,
  transfersOf,
} from './mock-inventory-core'
import { runTransfer } from './mock-inventory-transfer'

/** Inventario simulado: aplica las mismas reglas y códigos de error que el servidor. */
export function createMockInventoryService(): InventoryService {
  return {
    async listReasons(storeId) {
      await simulateNetwork(250)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_READ')
      return REASONS.map((reason) => ({ ...reason }))
    },

    async adjust(storeId, input) {
      await simulateNetwork(600)
      const store = getStore(storeId)
      requirePermission(store, 'INVENTORY_ADJUST')
      const reason = REASONS.find((candidate) => candidate.code === input.reasonCode)
      if (!reason) throw bad('INVALID_REASON', 'El motivo de ajuste no es válido.')
      if (!Number.isInteger(input.quantity) || (input.mode === 'SET' ? input.quantity < 0 : input.quantity === 0)) {
        throw bad('INVALID_QUANTITY', input.mode === 'SET' ? 'La cantidad debe ser 0 o más.' : 'La variación no puede ser 0.')
      }
      const row = listing(store, input.branchId, input.productId)
      if (!row) throw notFound('LISTING_NOT_FOUND', 'El producto no está listado en esa sucursal.')
      const next = input.mode === 'SET' ? input.quantity : row.quantity + input.quantity
      if (next > 1_000_000) throw bad('INVALID_QUANTITY', 'La existencia resultante es demasiado grande.')
      if (next === row.quantity) throw bad('NO_CHANGES', `La existencia ya es ${next}.`)
      const direction = next > row.quantity ? 'IN' : 'OUT'
      if (reason.direction !== 'ANY' && reason.direction !== direction) {
        throw bad('REASON_DIRECTION', `El motivo no corresponde a ${direction === 'IN' ? 'una entrada' : 'una salida'} de existencias.`)
      }
      if (next < 0) throw conflict('INSUFFICIENT_STOCK', 'La existencia no puede quedar en negativo.')
      const previous = row.quantity
      row.quantity = next
      return { ...record(store, row, previous, next, reason.code, { notes: input.notes?.trim() || null }) }
    },

    async listMovements(storeId, query) {
      await simulateNetwork()
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_READ')
      const from = query.from ? Date.parse(query.from) : undefined
      const to = query.to ? Date.parse(query.to) : undefined
      if (from !== undefined && to !== undefined && from > to) {
        throw bad('INVALID_DATE_RANGE', 'La fecha inicial debe ser anterior a la final.')
      }
      const rows = movementsOf(storeId)
        .filter(
          (movement) =>
            (!query.branchId || movement.branchId === query.branchId) &&
            (!query.productId || movement.productId === query.productId) &&
            (!query.reasonCode || movement.reasonCode === query.reasonCode) &&
            (from === undefined || Date.parse(movement.occurredAt) >= from) &&
            (to === undefined || Date.parse(movement.occurredAt) <= to),
        )
        .toSorted((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      return structuredClone(paginate(rows, query.page, query.size))
    },

    async listLowStock(storeId, branchId) {
      await simulateNetwork()
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_READ')
      if (branchId) activeBranch(store, branchId)
      return store.products
        .filter((row) => (!branchId || row.branchId === branchId) && row.quantity <= (row.minStock ?? DEFAULT_MIN_STOCK))
        .map((row) => ({
          productId: row.id,
          productName: row.name,
          sku: row.sku,
          branchId: row.branchId,
          branchName: row.branchName,
          stock: row.quantity,
          minStock: row.minStock ?? DEFAULT_MIN_STOCK,
        }))
        .toSorted((a, b) => a.stock - b.stock || a.productName.localeCompare(b.productName, 'es'))
    },

    async setMinStock(storeId, branchId, productId, minStock) {
      await simulateNetwork(400)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_UPDATE')
      if (minStock !== null && (!Number.isInteger(minStock) || minStock < 0 || minStock > 1_000_000)) {
        throw bad('VALIDATION_ERROR', 'El stock mínimo debe ser un entero entre 0 y 1.000.000.')
      }
      const row = listing(store, branchId, productId)
      if (!row) throw notFound('LISTING_NOT_FOUND', 'El producto no está listado en esa sucursal.')
      row.minStock = minStock
    },

    async transfer(storeId, input) {
      await simulateNetwork(800)
      const store = getStore(storeId)
      requirePermission(store, 'INVENTORY_TRANSFER')
      const known = input.idempotencyKey ? transferKeys.get(`${storeId}:${input.idempotencyKey}`) : undefined
      const existing = known ? transfersOf(storeId).find((transfer) => transfer.id === known) : undefined
      if (existing) return structuredClone(existing)
      const transfer = runTransfer(store, input)
      if (input.idempotencyKey) transferKeys.set(`${storeId}:${input.idempotencyKey}`, transfer.id)
      return structuredClone(transfer)
    },

    async listTransfers(storeId, query) {
      await simulateNetwork()
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_READ')
      const rows = transfersOf(storeId)
        .filter((transfer) => !query.branchId || transfer.fromBranchId === query.branchId || transfer.toBranchId === query.branchId)
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(summaryOf)
      return structuredClone(paginate(rows, query.page, query.size))
    },

    async getTransfer(storeId, transferId) {
      await simulateNetwork(300)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_READ')
      const transfer = transfersOf(storeId).find((candidate) => candidate.id === transferId)
      if (!transfer) throw notFound('TRANSFER_NOT_FOUND', 'No se encontró la transferencia.')
      return structuredClone(transfer)
    },

    async exportCsv(storeId, branchId) {
      await simulateNetwork(500)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_READ')
      if (branchId) activeBranch(store, branchId)
      const lines = store.products
        .filter((row) => !branchId || row.branchId === branchId)
        .map((row) =>
          [row.sku, row.partNumber, row.name, row.branchName, row.quantity, row.quantity, row.price, row.minStock, row.state].map(cell).join(';'),
        )
      const text = `${BOM}sku;referencia;nombre;sucursal;stock;stock_base;precio;stock_minimo;estado\r\n${lines.map((line) => `${line}\r\n`).join('')}`
      return { blob: new Blob([text], { type: 'text/csv;charset=UTF-8' }), filename: csvFilename() }
    },

    async importCsv(storeId, file, dryRun) {
      await simulateNetwork(700)
      const store = getStore(storeId)
      requirePermission(store, 'PRODUCT_UPDATE')
      requirePermission(store, 'INVENTORY_ADJUST')
      if (file.size > CSV_MAX_BYTES) throw bad('FILE_TOO_LARGE', 'El archivo supera el máximo de 2 MB.')
      return processCsv(store, await file.text(), dryRun)
    },
  }
}
