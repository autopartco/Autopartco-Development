import type { ProductBulkAction, ProductBulkResult, ProductRow } from '../../api/types'
import { isLowStock } from '../../lib/product-bulk'

export const STOCK_OPTIONS = [
  { value: 'agotado', label: 'Agotados' },
  { value: 'bajo', label: 'Stock bajo (en o bajo el mínimo)' },
  { value: 'disponible', label: 'Con existencias' },
]
export const IMAGE_OPTIONS = [
  { value: 'sin', label: 'Sin imágenes' },
  { value: 'con', label: 'Con imágenes' },
]

export const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function matchesStock(row: ProductRow, stock: string): boolean {
  if (stock === 'agotado') return row.quantity <= 0
  if (stock === 'bajo') return isLowStock(row)
  if (stock === 'disponible') return row.quantity > 0
  return true
}

export interface BulkOutcome {
  action: ProductBulkAction
  result: ProductBulkResult
  /** Nombres conocidos al momento de la acción (los eliminados ya no estarán en la lista). */
  names: Map<string, string>
}
