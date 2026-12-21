import type { Dispatch, SetStateAction } from 'react'
import { SearchXIcon } from 'lucide-react'
import { INPUT_CLASS } from '@/components/common/form-fields'
import { SearchField } from '@/components/common/search-field'
import { Checkbox } from '@/components/ui/checkbox'
import { formatNumber, pluralize } from '@/lib/format'
import type { ProductRow } from '../../api/types'
import { parseQuantity } from './model'

interface TransferSelectionListProps {
  originRows: ProductRow[]
  visible: ProductRow[]
  selected: Record<string, string>
  setSelected: Dispatch<SetStateAction<Record<string, string>>>
  q: string
  setQ: (value: string) => void
}

export function TransferSelectionList({ originRows, visible, selected, setSelected, q, setQ }: TransferSelectionListProps) {
  return   originRows.length === 0 ? (
    <p className="text-sm text-ap-muted">La sucursal de origen no tiene productos con existencias.</p>
  ) : (
    <div className="flex flex-col gap-3">
      <SearchField label="Buscar producto" value={q} onChange={setQ} placeholder="Nombre, SKU o referencia" />
      <ul aria-label="Productos de la sucursal de origen" className="max-h-96 divide-y divide-border overflow-auto rounded-lg border border-border">
        {visible.map((row) => {
          const checked = row.id in selected
          const text = selected[row.id] ?? ''
          const invalid = checked && parseQuantity(text, row.quantity) === undefined
          return (
            <li key={row.id} className={`flex flex-wrap items-center gap-3 p-3 ${checked ? 'bg-ap-red-tint shadow-[inset_3px_0_0_var(--ap-red)]' : ''}`}>
              <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(next) =>
                    setSelected((current) => {
                      const copy = { ...current }
                      if (next === true) copy[row.id] = '1'
                      else delete copy[row.id]
                      return copy
                    })
                  }
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ap-ink">{row.name}</span>
                  <span className="block text-xs text-ap-muted">
                    <span className="ap-ref">{row.sku ?? row.partNumber ?? 'Sin SKU'}</span> · <span className="tabular-nums">{pluralize(row.quantity, 'unidad disponible', 'unidades disponibles')}</span>
                  </span>
                </span>
              </label>
              {checked ? (
                <div className="flex flex-col gap-1">
                  <label htmlFor={`transf-cant-${row.id}`} className="sr-only">
                    Cantidad de {row.name} a transferir
                  </label>
                  <input
                    id={`transf-cant-${row.id}`}
                    inputMode="numeric"
                    autoComplete="off"
                    value={text}
                    aria-invalid={invalid || undefined}
                    onChange={(event) => setSelected((current) => ({ ...current, [row.id]: event.target.value }))}
                    className={`${INPUT_CLASS} w-24 text-right tabular-nums`}
                  />
                  {invalid ? <p className="text-xs font-medium text-ap-danger">1 a {formatNumber(row.quantity)}</p> : null}
                </div>
              ) : null}
            </li>
          )
        })}
        {visible.length === 0 ? (
          <li className="flex items-center gap-2 p-4 text-sm text-ap-muted">
            <SearchXIcon className="size-4" aria-hidden />
            Ningún producto coincide con la búsqueda.
          </li>
        ) : null}
      </ul>
    </div>
  )
}
