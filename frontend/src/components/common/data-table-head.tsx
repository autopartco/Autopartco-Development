import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react'
import type { DataColumn } from '@/components/common/data-table-types'
import { TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

interface DataTableHeadProps<T> {
  columns: DataColumn<T>[]
  sort: { columnId: string; direction: 'asc' | 'desc' } | undefined
  stickyClass: string | undefined
  onSort: (columnId: string) => void
}

export function DataTableHead<T>({ columns: shownColumns, sort, stickyClass, onSort }: DataTableHeadProps<T>) {
  return (
        <TableHeader className="@max-[40rem]:hidden">
          <TableRow>
            {shownColumns.map((column) => {
              const active = sort?.columnId === column.id
              const ariaSort = active ? (sort?.direction === 'asc' ? 'ascending' : 'descending') : column.sortValue ? 'none' : undefined
              return (
                <TableHead key={column.id} aria-sort={ariaSort} numeric={column.align === 'end'} className={cn(stickyClass, column.className)}>
                  {column.actions ? (
                    <span className="sr-only">{column.header}</span>
                  ) : column.sortValue ? (
                    <button
                      type="button"
                      onClick={() => onSort(column.id)}
                      className={cn(
                        '-mx-2 inline-flex h-9 items-center gap-1.5 rounded-md px-2 font-semibold hover:bg-ap-white hover:text-ap-ink pointer-coarse:h-11',
                        column.align === 'end' && 'flex-row-reverse',
                      )}
                    >
                      {column.header}
                      {active ? (
                        sort?.direction === 'asc' ? <ArrowUpIcon className="size-3.5" aria-hidden /> : <ArrowDownIcon className="size-3.5" aria-hidden />
                      ) : (
                        <ArrowUpDownIcon className="size-3.5 opacity-60" aria-hidden />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </TableHead>
              )
            })}
          </TableRow>
        </TableHeader>
  )
}
