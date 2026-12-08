import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ListFilterIcon, XIcon } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { SelectField } from '@/components/common/form-controls'
import { SearchField } from '@/components/common/search-field'
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/common/segmented'

export interface FilterOption {
  value: string
  label: string
}

export interface QuickFilterOption extends FilterOption {
  /** Conteo de filas con este valor, solo si el dato ya está en el cliente. */
  count?: number
}

export interface MoreFilter {
  id: string
  label: string
  /** `''` = sin filtrar. */
  value: string
  onChange(value: string): void
  options: FilterOption[]
  /** Texto de la opción vacía (`''`). Por defecto «Todos». */
  placeholder?: string
  disabled?: boolean
  /**
   * Si cuenta como filtro activo (chip quitable y «Más filtros (n)»). Por defecto, `value !== ''`. Sirve para valores
   * heredados que no son una elección del usuario (p. ej. la sucursal activa de la barra de contexto).
   */
  active?: boolean
}

/** Filtro activo que no es una lista (p. ej. una fecha dentro de `moreContent`). */
export interface ExtraActiveFilter {
  id: string
  /** Texto del chip, p. ej. «Desde: 1 dic 2026». */
  label: string
  onRemove(): void
}

export interface FilterBarProps {
  /** Nombre de la región de búsqueda para lectores de pantalla (p. ej. «Filtrar pedidos»). */
  label: string
  search?: { value: string; onChange(value: string): void; placeholder: string; label: string }
  /** Filtro principal como chips. Incluye la opción «Todos» con valor `''`. */
  quick?: {
    value: string
    onChange(value: string): void
    options: QuickFilterOption[]
    label: string
    /** Valor sin filtrar (no cuenta como filtro activo). Por defecto `''`. */
    defaultValue?: string
  }
  more?: MoreFilter[]
  /** Campos dentro de «Más filtros» que no son listas (p. ej. fechas). */
  moreContent?: ReactNode
  /** Filtros activos de `moreContent`, para sus chips y el conteo. */
  moreActive?: ExtraActiveFilter[]
  /** «Limpiar filtros», visible solo con algún filtro activo. */
  onClearAll(): void
  /** Al final de la barra, p. ej. el selector de columnas de `DataTable`. */
  trailing?: ReactNode
  className?: string
}

const BUTTON_CLASS =
  'inline-flex h-11 shrink-0 items-center gap-2 rounded-md border border-ap-line-strong bg-ap-white px-3 text-sm font-semibold text-ap-graphite ap-transition-colors hover:border-ap-graphite hover:bg-ap-paper data-popup-open:border-ap-graphite data-popup-open:bg-ap-paper'

/**
 * Barra de filtros de las listas del portal (§7.5, §21.5): búsqueda + un grupo de chips visible;
 * el resto va en «Más filtros (n)» y los filtros activos de ese menú se ven como chips quitables.
 *
 * Vive en `features/portal` (y no en `components/common`) porque compone `SelectField`, `SearchField` y
 * `segmentClass`, que son del portal; ponerla en `common` crearía una dependencia de `common` hacia `portal`.
 */
export function FilterBar({ label, search, quick, more = [], moreContent, moreActive = [], onClearAll, trailing, className }: FilterBarProps) {
  const quickLabelId = useId()
  const visibleMore = more.filter((filter) => filter.options.length > 0 || filter.value)
  const chips: ExtraActiveFilter[] = [
    ...visibleMore
      .filter((filter) => filter.active ?? Boolean(filter.value))
      .map((filter) => ({
        id: filter.id,
        label: `${filter.label}: ${filter.options.find((option) => option.value === filter.value)?.label ?? filter.value}`,
        onRemove: () => filter.onChange(''),
      })),
    ...moreActive,
  ]
  const chipsRef = useRef<HTMLDivElement>(null)
  const [chipsMore, setChipsMore] = useState(false)
  function measureChips() {
    const node = chipsRef.current
    if (node) setChipsMore(node.scrollLeft + node.clientWidth < node.scrollWidth - 1)
  }
  useEffect(() => {
    const node = chipsRef.current
    if (!node) return
    measureChips()
    const observer = new ResizeObserver(measureChips)
    observer.observe(node)
    if (node.firstElementChild) observer.observe(node.firstElementChild)
    return () => observer.disconnect()
  }, [])
  const anyActive = Boolean(search?.value.trim()) || (quick !== undefined && quick.value !== (quick.defaultValue ?? '')) || chips.length > 0

  return (
    <div role="search" aria-label={label} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        {search ? (
          <SearchField label={search.label} value={search.value} onChange={search.onChange} placeholder={search.placeholder} className="w-full sm:max-w-md sm:flex-1" />
        ) : null}
        {visibleMore.length > 0 || moreContent ? (
          <Popover>
            <PopoverTrigger className={BUTTON_CLASS}>
              <ListFilterIcon className="size-4" aria-hidden />
              {chips.length > 0 ? `Más filtros (${chips.length})` : 'Más filtros'}
            </PopoverTrigger>
            <PopoverContent aria-label="Más filtros" className="flex flex-col gap-4">
              {visibleMore.map((filter) => (
                <SelectField
                  key={filter.id}
                  id={filter.id}
                  label={filter.label}
                  placeholder={filter.placeholder ?? 'Todos'}
                  options={filter.options}
                  value={filter.value}
                  disabled={filter.disabled}
                  onChange={(event) => filter.onChange(event.target.value)}
                />
              ))}
              {moreContent}
            </PopoverContent>
          </Popover>
        ) : null}
        {trailing ? <div className="ml-auto flex shrink-0 items-end gap-2 empty:hidden">{trailing}</div> : null}
      </div>
      {quick ? (
        <div className="flex min-w-0 max-w-full flex-col">
          <span id={quickLabelId} className="sr-only">
            {quick.label}
          </span>
          {/* Fila propia bajo la búsqueda: una sola línea; si no cabe, scroll horizontal sin barra visible y un
              desvanecido a la derecha mientras quedan chips por ver. */}
          <div
            ref={chipsRef}
            onScroll={measureChips}
            className={cn(
              '-m-1 max-w-full overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
              chipsMore && 'mask-r-from-[calc(100%-2.5rem)]',
            )}
          >
            <div role="group" aria-labelledby={quickLabelId} className={cn(SEGMENT_GROUP_CLASS, 'flex-nowrap')}>
              {quick.options.map((option) => {
                const active = quick.value === option.value
                return (
                  <button
                    key={option.value || '__todos'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => quick.onChange(option.value)}
                    className={segmentClass(active, 'px-3')}
                  >
                    {option.label}
                    {option.count !== undefined ? (
                      <span className={cn('tabular-nums', active ? 'text-ap-white/80' : 'text-ap-muted')}>{option.count}</span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}
      {anyActive ? (
        <div className="flex flex-wrap items-center gap-2">
          {chips.length > 0 ? (
            <ul aria-label="Filtros activos" className="flex max-w-full flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <li key={chip.id} className="max-w-full">
                  <button
                    type="button"
                    onClick={chip.onRemove}
                    aria-label={`Quitar filtro ${chip.label}`}
                    className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-ap-line-strong bg-ap-paper py-1 pr-2 pl-3 text-sm text-ap-ink ap-transition-colors hover:border-ap-graphite pointer-coarse:min-h-11"
                  >
                    <span className="truncate">{chip.label}</span>
                    <XIcon className="size-3.5 shrink-0" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex min-h-9 items-center px-1 text-sm font-semibold text-ap-graphite underline underline-offset-4 hover:text-ap-ink pointer-coarse:min-h-11"
          >
            Limpiar filtros
          </button>
        </div>
      ) : null}
    </div>
  )
}
