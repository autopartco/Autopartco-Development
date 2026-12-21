import type { StockTransferSummary } from '../../api/types'

export type UiMode = 'ALL' | 'SELECTION' | 'ONE'

export const MODE_OPTIONS: { value: UiMode; label: string; hint: string }[] = [
  { value: 'ALL', label: 'Todo el stock de la sucursal', hint: 'Mueve todos los productos que tengan existencias.' },
  { value: 'SELECTION', label: 'Productos que elijas', hint: 'Marca varios productos y define la cantidad de cada uno.' },
  { value: 'ONE', label: 'Un solo producto', hint: 'Mueve unidades de un producto.' },
]

export const MODE_LABEL: Record<StockTransferSummary['mode'], string> = { ALL: 'Todo el stock', ITEMS: 'Productos elegidos' }

export function parseQuantity(text: string, max: number): number | undefined {
  if (!/^\d{1,7}$/.test(text.trim())) return undefined
  const value = Number(text)
  return value >= 1 && value <= max ? value : undefined
}
