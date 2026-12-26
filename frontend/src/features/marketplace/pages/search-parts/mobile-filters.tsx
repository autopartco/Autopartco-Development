import { useState } from 'react'
import { SlidersHorizontalIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { SearchFilters, type SearchFiltersProps } from '../../components/search/filters-panel'

/** Filtros en móvil y tablet: botón "Filtrar (n)" que abre una hoja inferior accesible. */
export function MobileFilters({
  activeCount,
  total,
  onClear,
  ...filters
}: SearchFiltersProps & { activeCount: number; total: number | undefined; onClear: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="outline" className="gap-2 px-3 lg:hidden" />}
        aria-label={
          activeCount > 0
            ? `Filtrar: ${activeCount} ${activeCount === 1 ? 'filtro activo' : 'filtros activos'}`
            : 'Filtrar resultados'
        }
      >
        <SlidersHorizontalIcon aria-hidden />
        <span className="tabular-nums">{activeCount > 0 ? `Filtrar (${activeCount})` : 'Filtrar'}</span>
      </SheetTrigger>
      {/* Cabecera y pie fijos; solo la lista de filtros hace scroll, así las acciones siempre se ven. */}
      <SheetContent side="bottom" className="max-h-[90svh] gap-0 rounded-t-xl p-0">
        <SheetHeader className="shrink-0 border-b border-ap-line px-5 py-4 pr-16">
          <SheetTitle className="text-block-title">Filtrar resultados</SheetTitle>
          <SheetDescription>Los resultados se actualizan al elegir cada filtro.</SheetDescription>
        </SheetHeader>
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          <SearchFilters {...filters} />
        </div>
        <SheetFooter className="mt-0 grid shrink-0 grid-cols-2 gap-2 border-t border-ap-line px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" onClick={onClear} disabled={activeCount === 0}>
            Limpiar
          </Button>
          <SheetClose render={<Button />}>
            {total === undefined ? 'Ver resultados' : `Ver ${pluralize(total, 'resultado', 'resultados')}`}
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
