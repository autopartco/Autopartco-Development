import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { getProductService } from '../../api/product-service'
import type { ProductBulkAction, ProductBulkInput, ProductRow } from '../../api/types'
import type { BulkPriceInput } from '../../components/bulk-price-dialog'
import { usePortal } from '../../context'
import { actionErrorMessage } from '@/lib/errors'
import { BULK_DELETE_MAX, BULK_DONE, BULK_MAX } from '../../lib/product-bulk'
import type { BulkOutcome } from './model'

/** Selección múltiple y acciones en lote de la tabla de productos. */
export function useProductBulk(rows: ProductRow[], filtered: ProductRow[]) {
  const { storeId, can, promptUpgrade, invalidateStore } = usePortal()
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [bulkBusy, setBulkBusy] = useState<ProductBulkAction>()
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [bulkPublish, setBulkPublish] = useState<'PUBLISH' | 'UNPUBLISH'>()
  const [priceOpen, setPriceOpen] = useState(false)
  const [outcome, setOutcome] = useState<BulkOutcome>()

  // Solo cuentan los seleccionados que siguen existiendo (tras eliminar o recargar).
  const existing = useMemo(() => new Set(rows.map((row) => row.id)), [rows])
  const selectedIds = [...selected].filter((id) => existing.has(id))
  const filteredIds = [...new Set(filtered.map((row) => row.id))]
  const allFilteredSelected = filteredIds.length > 0 && filteredIds.every((id) => selected.has(id))
  const someFilteredSelected = filteredIds.some((id) => selected.has(id))

  const canPublish = can('PRODUCT_PUBLISH')
  const canDelete = can('PRODUCT_DELETE')
  const canUpdate = can('PRODUCT_UPDATE')
  const canBulk = canPublish || canDelete || canUpdate
  const tooMany = selectedIds.length > BULK_MAX
  const tooManyToDelete = selectedIds.length > BULK_DELETE_MAX

  function toggle(id: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function toggleFiltered(checked: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      for (const id of filteredIds) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  const nameOf = () => new Map(rows.map((row) => [row.id, row.name]))

  /** Ejecuta la acción; lanza si falla (para que los diálogos muestren el motivo). */
  async function runBulk(input: Omit<ProductBulkInput, 'productIds'>): Promise<void> {
    const names = nameOf()
    const result = await (await getProductService()).bulk(storeId, { ...input, productIds: selectedIds })
    setOutcome({ action: input.action, result, names })
    setSelected(new Set())
    invalidateStore()
    const done = BULK_DONE[input.action]
    toast.success(`${result.affected} ${result.affected === 1 ? done.one : done.many}${result.skipped.length > 0 ? `; ${result.skipped.length} sin cambios (mira el detalle)` : ''}.`)
  }

  async function publishSelected(action: 'PUBLISH' | 'UNPUBLISH') {
    setBulkBusy(action)
    try {
      await runBulk({ action })
    } catch (error) {
      if (!promptUpgrade(error)) toast.error(actionErrorMessage(error, 'No pudimos cambiar la publicación. Inténtalo de nuevo.'))
    } finally {
      setBulkBusy(undefined)
    }
  }

  async function adjustPrices(input: BulkPriceInput) {
    try {
      await runBulk({ action: 'PRICE', branchId: input.branchId, priceMode: input.priceMode, value: input.value })
      setPriceOpen(false)
    } catch (error) {
      if (promptUpgrade(error)) {
        setPriceOpen(false)
        return
      }
      throw error
    }
  }

  return {
    selected, setSelected, bulkBusy, confirmBulkDelete, setConfirmBulkDelete, bulkPublish, setBulkPublish, priceOpen, setPriceOpen, outcome, setOutcome,
    selectedIds, filteredIds, allFilteredSelected, someFilteredSelected, canPublish, canDelete, canUpdate, canBulk, tooMany, tooManyToDelete,
    toggle, toggleFiltered, runBulk, publishSelected, adjustPrices,
  }
}
