import { useState } from 'react'
import { toast } from 'sonner'
import { INPUT_CLASS } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { getInventoryService } from '../../api/inventory-service'
import type { LowStockItem } from '../../api/types'
import { usePortal } from '../../context'
import { inventoryErrorMessage } from '../../lib/inventory'
import { parseCount } from './model'

/** Edición del stock mínimo de un listado: valor propio o el mínimo general. */
export function MinStockEditor({ item }: { item: LowStockItem }) {
  const { storeId, invalidateStore } = usePortal()
  const [draft, setDraft] = useState(String(item.minStock))
  const save = useSubmitOnce(async (minStock: number | null) => (await getInventoryService()).setMinStock(storeId, item.branchId, item.productId, minStock))
  const parsed = parseCount(draft)
  const invalid = parsed === undefined
  const key = `${item.productId}:${item.branchId}`

  async function run(value: number | null) {
    const result = await save.run(value)
    if (result.status === 'ok') {
      invalidateStore()
      toast.success(value === null ? `“${item.productName}” usa el mínimo general.` : `Mínimo de “${item.productName}” en ${item.branchName}: ${value}.`)
    } else if (result.status === 'error') {
      toast.error(inventoryErrorMessage(result.error, 'No pudimos guardar el stock mínimo. Inténtalo de nuevo.'))
    }
  }

  return (
    <form
      className="flex flex-wrap items-start justify-end gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (parsed !== undefined && parsed !== item.minStock) void run(parsed)
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`min-${key}`} className="sr-only">
          Stock mínimo de {item.productName} en {item.branchName}
        </label>
        <input
          id={`min-${key}`}
          inputMode="numeric"
          autoComplete="off"
          value={draft}
          disabled={save.pending}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `min-err-${key}` : undefined}
          onChange={(event) => setDraft(event.target.value)}
          className={`${INPUT_CLASS} w-24 text-right tabular-nums`}
        />
        {invalid ? (
          <p id={`min-err-${key}`} className="text-xs font-medium text-ap-danger">
            Escribe un entero, 0 o más.
          </p>
        ) : null}
      </div>
      <Button type="submit" variant="outline" className="h-11 px-3" loading={save.pending} disabled={invalid || parsed === item.minStock}>
        Guardar
      </Button>
      <Button type="button" variant="ghost" className="h-11 px-3" loading={save.pending} onClick={() => void run(null)}>
        Usar el mínimo general
      </Button>
    </form>
  )
}
