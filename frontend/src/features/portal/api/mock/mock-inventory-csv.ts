import type { CsvImportError, CsvImportResult, ProductRow } from '../types'
import { type MockStore, newId } from './mock-state'
import { CSV_MAX_ROWS, DEFAULT_MIN_STOCK, bad, record } from './mock-inventory-core'

export const BOM = '﻿'

/** Neutraliza celdas que un programa de hojas de cálculo leería como fórmula. */
export function cell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@]/.test(text)) text = `'${text}`
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function parseCsv(text: string): { line: number; cells: string[] }[] {
  const records: { line: number; cells: string[] }[] = []
  let cells: string[] = []
  let current = ''
  let quoted = false
  let line = 1
  let startLine = 1
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        current += '"'
        i += 1
      } else if (char === '"') quoted = false
      else {
        if (char === '\n') line += 1
        current += char
      }
    } else if (char === '"') quoted = true
    else if (char === ';') {
      cells.push(current)
      current = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      cells.push(current)
      if (cells.some((value) => value.trim() !== '')) records.push({ line: startLine, cells })
      cells = []
      current = ''
      line += 1
      startLine = line
    } else current += char
  }
  if (quoted) throw bad('INVALID_CSV', 'El archivo tiene comillas sin cerrar.')
  cells.push(current)
  if (cells.some((value) => value.trim() !== '')) records.push({ line: startLine, cells })
  if (records.length > CSV_MAX_ROWS + 1) throw bad('TOO_MANY_ROWS', 'El archivo supera el máximo de filas permitido.')
  return records
}

const headerKey = (value: string) =>
  value.replace(BOM, '').trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function parseWhole(value: string): number | undefined {
  return /^\d{1,9}$/.test(value) ? Number(value) : undefined
}

function parsePrice(value: string): number | undefined {
  let text = value
  if (/^\d{1,3}([.,]\d{3})+$/.test(text)) text = text.replace(/[.,]/g, '')
  if (!/^\d{1,10}([.,]\d{1,2})?$/.test(text)) return undefined
  const price = Number(text.replace(',', '.'))
  return price > 0 ? price : undefined
}

export async function processCsv(store: MockStore, text: string, dryRun: boolean): Promise<CsvImportResult> {
  const records = parseCsv(text)
  const [head, ...data] = records
  if (!head) throw bad('EMPTY_FILE', 'El archivo no tiene datos.')
  const columns = new Map<string, number>()
  head.cells.forEach((name, index) => {
    if (!columns.has(headerKey(name))) columns.set(headerKey(name), index)
  })
  if (!columns.has('sucursal') || !(columns.has('sku') || columns.has('referencia'))) {
    throw bad('INVALID_HEADER', 'La cabecera debe incluir sucursal y sku o referencia.')
  }
  if (!(columns.has('stock') || columns.has('precio') || columns.has('stock_minimo'))) {
    throw bad('INVALID_HEADER', 'La cabecera debe incluir al menos una de: stock, precio, stock_minimo.')
  }
  const value = (cells: string[], name: string) => {
    const index = columns.get(name)
    return index === undefined ? '' : (cells[index] ?? '').trim()
  }

  const errors: CsvImportError[] = []
  const seen = new Set<ProductRow>()
  const changes: { row: ProductRow; stock?: number; price?: number; minStock?: number }[] = []
  for (const { line, cells } of data) {
    const fail = (code: string, message: string) => errors.push({ line, code, message })
    const before = errors.length
    const branchName = value(cells, 'sucursal')
    const sku = value(cells, 'sku')
    const key = sku || value(cells, 'referencia')
    if (!branchName) fail('MISSING_BRANCH', 'Falta la sucursal.')
    if (!key) fail('MISSING_PRODUCT_KEY', 'Falta el SKU o la referencia.')
    const stockText = value(cells, 'stock')
    const minText = value(cells, 'stock_minimo')
    const priceText = value(cells, 'precio')
    const stock = stockText ? parseWhole(stockText) : undefined
    const baseText = value(cells, 'stock_base')
    const base = baseText ? parseWhole(baseText) : undefined
    const minStock = minText ? parseWhole(minText) : undefined
    const price = priceText ? parsePrice(priceText) : undefined
    if (stockText && stock === undefined) fail('INVALID_STOCK', 'El stock debe ser un entero mayor o igual a 0.')
    if (baseText && base === undefined) fail('INVALID_STOCK', 'El stock base debe ser un entero mayor o igual a 0.')
    if (minText && minStock === undefined) fail('INVALID_MIN_STOCK', 'El stock mínimo debe ser un entero mayor o igual a 0.')
    if (priceText && price === undefined) fail('INVALID_PRICE', 'El precio debe ser un valor en pesos mayor que 0.')
    if (errors.length > before) continue

    const matches = store.products.filter(
      (row) =>
        row.branchName.toLowerCase() === branchName.toLowerCase() &&
        (sku ? row.sku?.toLowerCase() === key.toLowerCase() : row.partNumber?.toLowerCase() === key.toLowerCase()),
    )
    if (matches.length === 0) {
      fail('PRODUCT_NOT_FOUND', `No existe un producto con SKU o referencia ${key} en la sucursal ${branchName}.`)
      continue
    }
    if (matches.length > 1) {
      fail('AMBIGUOUS_PRODUCT', `Hay más de un producto con ${key} en la sucursal ${branchName}.`)
      continue
    }
    const row = matches[0] as ProductRow
    if (seen.has(row)) {
      fail('DUPLICATE_ROW', 'El producto ya aparece en otra fila para esa sucursal.')
      continue
    }
    seen.add(row)
    // Con stock_base se aplica la diferencia (stock - stock_base) sobre el stock actual.
    let target = stock
    if (stock !== undefined && base !== undefined) {
      target = row.quantity + (stock - base)
      if (target < 0) {
        fail('STOCK_CHANGED', 'El stock cambió desde la exportación y no alcanza; exporta de nuevo.')
        continue
      }
    }
    const changed =
      (target !== undefined && target !== row.quantity) ||
      (price !== undefined && price !== row.price) ||
      (minStock !== undefined && minStock !== (row.minStock ?? DEFAULT_MIN_STOCK))
    if (changed) changes.push({ row, stock: target, price, minStock })
  }

  if (!dryRun && errors.length === 0) {
    const jobId = newId('imp')
    for (const { row, stock, price, minStock } of changes) {
      if (price !== undefined) {
        row.price = price
        row.effectivePrice = Math.max(0, price - row.discountAmount)
      }
      if (minStock !== undefined) row.minStock = minStock
      if (stock !== undefined && stock !== row.quantity) {
        const previous = row.quantity
        row.quantity = stock
        record(store, row, previous, stock, 'CSV_IMPORT', { referenceType: 'IMPORT_JOB', referenceId: jobId })
      }
    }
  }
  return { rows: data.length, updated: !dryRun && errors.length > 0 ? 0 : changes.length, errors }
}
