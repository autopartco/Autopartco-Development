import { useEffect, useMemo, useState, type ComponentType, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { CornerDownLeftIcon, SearchIcon, type LucideProps } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { fuzzyScore } from '@/lib/fuzzy'

export type Group = string

export interface PaletteItem {
  id: string
  group: Group
  label: string
  hint?: string
  /** Ruta que abre el elemento: la paleta del portal la resuelve bajo `/portal/:storeId/`. */
  to: string
  icon: ComponentType<LucideProps>
  /** Texto sobre el que busca la coincidencia difusa. */
  search: string
}

/** Contenido y textos de una paleta; el portal y `/admin` aportan los suyos. */
export interface PaletteSource {
  items: PaletteItem[]
  /** Aún llegan datos de servidor (productos, pedidos…): se avisa al buscar. */
  loading: boolean
  failed: boolean
}

export interface PaletteConfig {
  /**
   * Hook que entrega los elementos; se llama al abrir la paleta, no al cargar la página. Recibe el texto escrito con
   * debounce (250 ms): los datos de servidor se piden solo al buscar, nunca al abrir (§22.5).
   */
  useSource: (query: string) => PaletteSource
  /** Grupos en su orden de presentación y cuántos resultados muestra cada uno. */
  groupOrder: Group[]
  groupLimit: Record<Group, number>
  /** Grupos que se muestran sin escribir nada. */
  browseGroups: Group[]
  /** Convierte `to` en la ruta final. */
  resolve: (to: string) => string
  inputLabel: string
  placeholder: string
  description: string
  /** Texto mientras cargan los datos de servidor (opcional). */
  loadingText?: string
  failedText?: string
  emptyHint: string
}

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** Botón visible de la cabecera que abre la paleta. */
export function CommandPaletteButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      aria-label="Buscar o ir a… (Ctrl K)"
      aria-keyshortcuts="Control+K Meta+K"
      className="h-11 shrink-0 gap-2 px-3 text-ap-white hover:bg-sidebar-accent hover:text-ap-white aria-expanded:bg-sidebar-accent sm:border sm:border-ap-line-on-dark"
    >
      <SearchIcon className="size-[1.125rem]" aria-hidden />
      <span className="hidden sm:inline">Buscar o ir a…</span>
      <kbd aria-hidden className="hidden rounded-sm border border-ap-line-on-dark px-1.5 py-0.5 font-mono text-[0.6875rem] text-ap-on-dark-muted md:inline">
        {isMac() ? '⌘K' : 'Ctrl K'}
      </kbd>
    </Button>
  )
}

/** Texto mínimo para pedir datos al servidor. */
export const MIN_SERVER_QUERY = 2
const QUERY_DEBOUNCE_MS = 250

function PaletteBody({ onClose, config }: { onClose: () => void; config: PaletteConfig }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [settledQuery, setSettledQuery] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledQuery(query), QUERY_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [query])
  const { items, loading, failed } = config.useSource(settledQuery)
  const waiting = (loading || query !== settledQuery) && query.trim().length >= MIN_SERVER_QUERY
  const [active, setActive] = useState(0)

  const results = useMemo(() => {
    const term = query.trim()
    const pool = term ? items : items.filter((item) => config.browseGroups.includes(item.group))
    const scored = pool
      .map((item) => {
        // El título manda: una coincidencia en él supera siempre a una en palabras clave o datos extra.
        const inLabel = fuzzyScore(term, item.label)
        const inExtra = inLabel === null ? fuzzyScore(term, item.search) : null
        const score = inLabel !== null ? inLabel + 300 : inExtra !== null ? inExtra / 2 : null
        return { item, score }
      })
      .filter((entry): entry is { item: PaletteItem; score: number } => entry.score !== null)
    const grouped = config.groupOrder
      .map((group) =>
        scored
          .filter((entry) => entry.item.group === group)
          .toSorted((a, b) => b.score - a.score)
          .slice(0, config.groupLimit[group] ?? 6),
      )
      .filter((entries) => entries.length > 0)
    // Con texto escrito, el grupo con la mejor coincidencia va primero.
    if (term) grouped.sort((a, b) => (b[0]?.score ?? 0) - (a[0]?.score ?? 0))
    return grouped.map((entries) => entries.map((entry) => entry.item))
  }, [items, query, config])

  const flat = results.flat()
  const current = flat.length === 0 ? -1 : Math.min(active, flat.length - 1)
  const activeId = current >= 0 ? `cmd-${flat[current]?.id}` : undefined

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  function run(item: PaletteItem | undefined) {
    if (!item) return
    onClose()
    void navigate(config.resolve(item.to))
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (flat.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((current + 1) % flat.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current - 1 + flat.length) % flat.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run(flat[current])
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border px-4">
        <SearchIcon className="size-5 shrink-0 text-ap-muted" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-label={config.inputLabel}
          aria-expanded
          aria-controls="cmd-listbox"
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          placeholder={config.placeholder}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ap-muted"
        />
      </div>

      <div id="cmd-listbox" role="listbox" aria-label="Resultados" className="max-h-[min(24rem,50svh)] overflow-y-auto p-2">
        {results.map((entries) => {
          const group = entries[0]?.group
          return (
            <div key={group} role="group" aria-labelledby={`cmd-group-${group}`} className="pb-1">
              <p id={`cmd-group-${group}`} className="ap-index px-2 pt-2 pb-1">
                {group}
              </p>
              {entries.map((item) => {
                const selected = flat[current]?.id === item.id
                return (
                  <div
                    key={item.id}
                    id={`cmd-${item.id}`}
                    role="option"
                    aria-selected={selected}
                    onPointerMove={() => setActive(flat.findIndex((entry) => entry.id === item.id))}
                    onClick={() => run(item)}
                    className={cn('flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2.5 py-2', selected && 'bg-ap-paper shadow-[inset_2px_0_0_var(--ap-red)]')}
                  >
                    <item.icon className="size-4 shrink-0 text-ap-muted" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.label}</span>
                    {item.hint ? <span className="hidden max-w-[55%] truncate text-xs text-ap-muted sm:inline">{item.hint}</span> : null}
                    {selected ? <CornerDownLeftIcon className="size-3.5 shrink-0 text-ap-muted" aria-hidden /> : null}
                  </div>
                )
              })}
            </div>
          )
        })}
        {flat.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-ap-muted">
            {waiting && config.loadingText ? config.loadingText : `Nada coincide con “${query}”. ${config.emptyHint}`}
          </p>
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {flat.length === 0 ? 'Sin resultados' : `${flat.length} resultados`}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2.5 text-xs text-ap-muted">
        <span>↑↓ para moverte</span>
        <span>Enter para abrir</span>
        <span>Esc para cerrar</span>
        {waiting && config.loadingText ? <span className="ml-auto">{config.loadingText}</span> : null}
        {failed && config.failedText ? <span className="ml-auto font-medium text-ap-warning">{config.failedText}</span> : null}
      </div>
    </>
  )
}

/** Diálogo de paleta de comandos (Ctrl K), común al portal y a `/admin`: cada uno aporta su contenido. */
export function PaletteDialog({ open, onOpenChange, config }: { open: boolean; onOpenChange: (open: boolean) => void; config: PaletteConfig }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="top-[10svh] max-w-xl translate-y-0 gap-0 p-0 sm:p-0">
        <DialogTitle className="sr-only">Buscar o ir a…</DialogTitle>
        <DialogDescription className="sr-only">{config.description}</DialogDescription>
        <PaletteBody onClose={() => onOpenChange(false)} config={config} />
      </DialogContent>
    </Dialog>
  )
}
