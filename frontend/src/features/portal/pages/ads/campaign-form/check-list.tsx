import type { PickItem } from './model'

/** Lista de casillas con nombre accesible (fieldset y legend) y desplazamiento propio si es larga. */
export function CheckList({
  legend,
  hint,
  items,
  selected,
  onToggle,
  empty,
  scroll,
}: {
  legend: string
  hint?: string
  items: PickItem[]
  selected: string[]
  onToggle: (id: string) => void
  empty: string
  scroll?: boolean
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-sm font-semibold text-ap-ink">{legend}</legend>
      {hint ? <p className="text-xs text-ap-muted">{hint}</p> : null}
      {items.length === 0 ? (
        <p className="rounded-md border border-ap-line bg-ap-paper p-3 text-sm text-ap-muted">{empty}</p>
      ) : (
        <ul className={`flex flex-col divide-y divide-ap-line rounded-md border border-ap-line ${scroll ? 'max-h-72 overflow-y-auto' : ''}`}>
          {items.map((item) => {
            const checked = selected.includes(item.id)
            return (
              <li key={item.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-ap-paper">
                  <input type="checkbox" className="size-4 shrink-0 accent-ap-graphite" checked={checked} onChange={() => onToggle(item.id)} />
                  <span className="min-w-0 flex-1 text-sm text-ap-ink">{item.label}</span>
                  {item.detail ? <span className="ap-ref shrink-0 text-ap-muted">{item.detail}</span> : null}
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </fieldset>
  )
}
