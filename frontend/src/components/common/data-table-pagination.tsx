import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'

interface DataTablePaginationProps {
  caption: string
  current: number
  pages: number
  pageSize: number
  total: number
  onPage: (page: number) => void
}

export function DataTablePagination({ caption, current, pages, pageSize, total, onPage }: DataTablePaginationProps) {
  return (
      <nav aria-label={`Paginación: ${caption}`} className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p role="status" className="text-ap-muted tabular-nums">
          Mostrando {current * pageSize + 1}–{Math.min((current + 1) * pageSize, total)} de {total}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onPage(current - 1)}
            disabled={current === 0}
            className="inline-flex h-11 items-center gap-1 rounded-md border border-input bg-ap-white px-3 font-semibold text-ap-graphite transition-colors hover:border-ap-graphite hover:bg-ap-paper disabled:pointer-events-none disabled:opacity-50"
          >
            <ChevronLeftIcon className="size-4" aria-hidden />
            Anterior
          </button>
          <span className="px-1 text-ap-muted tabular-nums">
            Página {current + 1} de {pages}
          </span>
          <button
            type="button"
            onClick={() => onPage(current + 1)}
            disabled={current >= pages - 1}
            className="inline-flex h-11 items-center gap-1 rounded-md border border-input bg-ap-white px-3 font-semibold text-ap-graphite transition-colors hover:border-ap-graphite hover:bg-ap-paper disabled:pointer-events-none disabled:opacity-50"
          >
            Siguiente
            <ChevronRightIcon className="size-4" aria-hidden />
          </button>
        </div>
      </nav>
  )
}
