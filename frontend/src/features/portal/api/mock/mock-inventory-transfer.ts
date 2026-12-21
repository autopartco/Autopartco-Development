import type { ProductRow, StockTransfer, StockTransferItem, TransferInput } from '../types'
import { type MockStore, newId } from './mock-state'
import { MAX_ALL_ITEMS, MAX_TRANSFER_ITEMS, activeBranch, actorOf, bad, conflict, listing, notFound, record, transfersOf } from './mock-inventory-core'

export function runTransfer(store: MockStore, input: TransferInput): StockTransfer {
  const storeId = store.summary.storeId
  if (input.fromBranchId === input.toBranchId) throw bad('SAME_BRANCH', 'La sucursal de origen y la de destino deben ser distintas.')
  const from = activeBranch(store, input.fromBranchId)
  const to = activeBranch(store, input.toBranchId)

  let lines: { productId: string; quantity: number }[]
  if (input.mode === 'ALL') {
    lines = store.products
      .filter((row) => row.branchId === from.id && row.quantity > 0)
      .map((row) => ({ productId: row.id, quantity: row.quantity }))
    if (lines.length === 0) throw conflict('TRANSFER_EMPTY', 'La sucursal de origen no tiene existencias para transferir.')
    if (lines.length > MAX_ALL_ITEMS) throw conflict('TRANSFER_TOO_LARGE', 'La sucursal tiene demasiados productos para transferirlos de una vez.')
  } else {
    const items = input.items ?? []
    if (items.length === 0 || items.length > MAX_TRANSFER_ITEMS) {
      throw bad('VALIDATION_ERROR', `Indica entre 1 y ${MAX_TRANSFER_ITEMS} productos a transferir.`)
    }
    if (items.some((item) => !Number.isInteger(item.quantity) || item.quantity < 1)) {
      throw bad('INVALID_QUANTITY', 'Cada producto debe tener una cantidad mayor que 0.')
    }
    const seen = new Set<string>()
    const duplicated = items.filter((item) => (seen.has(item.productId) ? true : (seen.add(item.productId), false)))
    if (duplicated.length > 0) throw bad('DUPLICATE_PRODUCT', 'Un producto aparece más de una vez.', duplicated.map((item) => item.productId))
    if (items.some((item) => !listing(store, from.id, item.productId))) {
      throw notFound('LISTING_NOT_FOUND', 'Algún producto no está listado en la sucursal de origen.')
    }
    const short = items.flatMap((item) => {
      const available = listing(store, from.id, item.productId)?.quantity ?? 0
      return item.quantity > available ? [{ productId: item.productId, requested: item.quantity, available }] : []
    })
    if (short.length > 0) throw conflict('INSUFFICIENT_STOCK', 'No hay existencias suficientes en la sucursal de origen.', short)
    lines = items
  }

  const transferId = newId('trf')
  const items: StockTransferItem[] = lines.map((line) => {
    const source = listing(store, from.id, line.productId) as ProductRow
    let target = listing(store, to.id, line.productId)
    if (!target) {
      target = { ...source, branchId: to.id, branchName: to.name, quantity: 0, minStock: null }
      store.products.push(target)
    }
    const fromBefore = source.quantity
    const toBefore = target.quantity
    source.quantity = fromBefore - line.quantity
    target.quantity = toBefore + line.quantity
    record(store, source, fromBefore, source.quantity, 'TRANSFER_OUT', { referenceType: 'TRANSFER_ITEM', referenceId: transferId })
    record(store, target, toBefore, target.quantity, 'TRANSFER_IN', { referenceType: 'TRANSFER_ITEM', referenceId: transferId })
    return { productId: line.productId, productName: source.name, quantity: line.quantity, fromStock: source.quantity, toStock: target.quantity }
  })

  const transfer: StockTransfer = {
    id: transferId,
    fromBranchId: from.id,
    fromBranchName: from.name,
    toBranchId: to.id,
    toBranchName: to.name,
    mode: input.mode,
    totalUnits: items.reduce((sum, item) => sum + item.quantity, 0),
    itemCount: items.length,
    notes: input.notes?.trim() || null,
    actorName: actorOf(store),
    createdAt: new Date().toISOString(),
    items,
  }
  transfersOf(storeId).push(transfer)
  return transfer
}
