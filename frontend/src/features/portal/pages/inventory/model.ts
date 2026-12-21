import type { ProductRow } from '../../api/types'

export const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const rowKey = (row: ProductRow) => `${row.id}:${row.branchId}`

export function matchesStock(row: ProductRow, stock: string): boolean {
  if (stock === 'agotado') return row.quantity <= 0
  if (stock === 'disponible') return row.quantity > 0
  return true
}

/** Entero >= 0 hasta 1.000.000, o `undefined` si el texto no es una cantidad válida. */
export function parseCount(text: string): number | undefined {
  if (!/^\d{1,7}$/.test(text.trim())) return undefined
  const value = Number(text)
  return value <= 1_000_000 ? value : undefined
}
