import { useState } from 'react'
import { SlidersHorizontalIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { pluralize } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ServiceSearchResult, ServiceSort } from '../../api/types'
import { ServiceFilters, type ServiceFiltersProps } from '../service-filters'
import { SORT_ITEMS, type ChipSpec } from './service-results-copy'

export function ActiveFilters({
  chips,
  onClear,
}: {
  chips: ChipSpec[]
  onClear: () => void
}) {
  if (chips.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="ap-index mr-1">Filtros</p>
      <ul className="contents">
        {chips.map((chip) => (
          <li key={chip.key}>
            <button
              type="button"
              onClick={chip.remove}
              aria-label={`Quitar filtro: ${chip.label}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-ap-graphite bg-ap-paper pr-2 pl-2.5 text-sm text-ap-ink transition-colors hover:bg-ap-white pointer-coarse:h-11"
            >
              <span className="font-medium">{chip.label}</span>
              <XIcon className="size-3.5 text-ap-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {chips.length > 1 ? (
        <Button variant="link" className="px-1" onClick={onClear}>
          Quitar todos
        </Button>
      ) : null}
    </div>
  )
}

export function MobileFilters({
  activeCount,
  total,
  onClear,
  ...filters
}: ServiceFiltersProps & { activeCount: number; total: number | undefined; onClear: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="outline" className="gap-2 px-3 lg:hidden" />}
        aria-label={
          activeCount > 0 ? `Filtrar: ${activeCount} ${activeCount === 1 ? 'filtro activo' : 'filtros activos'}` : 'Filtrar resultados'
        }
      >
        <SlidersHorizontalIcon aria-hidden />
        <span className="tabular-nums">{activeCount > 0 ? `Filtrar (${activeCount})` : 'Filtrar'}</span>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[90svh] gap-0 rounded-t-xl p-0">
        <SheetHeader className="shrink-0 border-b border-ap-line px-5 py-4 pr-16">
          <SheetTitle className="text-block-title">Filtrar servicios</SheetTitle>
          <SheetDescription>Los resultados se actualizan al elegir cada filtro.</SheetDescription>
        </SheetHeader>
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          <ServiceFilters {...filters} />
        </div>
        <SheetFooter className="mt-0 grid shrink-0 grid-cols-2 gap-2 border-t border-ap-line px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" onClick={onClear} disabled={activeCount === 0}>
            Limpiar
          </Button>
          <SheetClose render={<Button />}>
            {total === undefined ? 'Ver resultados' : `Ver ${pluralize(total, 'servicio', 'servicios')}`}
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

export function ServiceSortSelect({ value, onChange }: { value: ServiceSort; onChange: (value: ServiceSort) => void }) {
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="orden-servicios" className="hidden text-sm font-normal text-ap-muted sm:block">
        Orden
      </Label>
      <Select items={SORT_ITEMS} value={value} onValueChange={(next) => next && onChange(next as ServiceSort)}>
        <SelectTrigger id="orden-servicios" aria-label="Ordenar por" className="h-11 min-w-40 bg-ap-white">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {SORT_ITEMS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function ViewToggle({ value, onChange }: { value: 'list' | 'map'; onChange: (value: 'list' | 'map') => void }) {
  const option = (view: 'list' | 'map', label: string) => (
    <button
      type="button"
      aria-pressed={value === view}
      onClick={() => onChange(view)}
      className={cn(
        'inline-flex min-h-11 items-center px-3 text-sm font-medium transition-colors first:rounded-l-md last:rounded-r-md',
        value === view ? 'bg-ap-graphite text-ap-white' : 'bg-ap-white text-ap-ink hover:bg-ap-paper',
      )}
    >
      {label}
    </button>
  )
  return (
    <div role="group" aria-label="Vista de resultados" className="flex divide-x divide-input overflow-hidden rounded-md border border-input">
      {option('list', 'Lista')}
      {option('map', 'Con mapa')}
    </div>
  )
}

export function ResultCount({ page, loading }: { page: ServiceSearchResult | undefined; loading: boolean }) {
  return (
    <p role="status" aria-live="polite" className="text-sm text-ap-muted tabular-nums">
      {page && !loading ? (
        <>
          <strong className="font-semibold text-ap-ink">{pluralize(page.total, 'servicio', 'servicios')}</strong>
          {page.totalPages > 1 ? ` · página ${page.page} de ${page.totalPages}` : ''}
        </>
      ) : (
        'Buscando servicios…'
      )}
    </p>
  )
}
