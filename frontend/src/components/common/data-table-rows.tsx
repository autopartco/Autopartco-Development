import type { MouseEvent } from 'react'
import { Link } from 'react-router'
import type { DataColumn } from '@/components/common/data-table-types'
import { TableBody, TableCell, TableHead, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

interface DataTableRowsProps<T> {
  rows: T[]
  columns: DataColumn<T>[]
  getRowId: (row: T) => string
  clickable: boolean
  rowHref?: (row: T) => string
  linkColumnId: string | undefined
  density: 'comfortable' | 'compact'
  onActivate: (event: MouseEvent<HTMLTableRowElement>, row: T) => void
}

export function DataTableRows<T>({ rows: visible, columns: shownColumns, getRowId, clickable, rowHref, linkColumnId, density, onActivate }: DataTableRowsProps<T>) {
  return (
        <TableBody className="@max-[40rem]:block @max-[40rem]:space-y-3 @max-[40rem]:p-3">
          {visible.map((row) => (
            <TableRow
              key={getRowId(row)}
              onClick={clickable ? (event) => onActivate(event, row) : undefined}
              onAuxClick={rowHref ? (event) => onActivate(event, row) : undefined}
              className={cn(
                clickable && 'cursor-pointer',
                'hover:bg-ap-paper @max-[40rem]:mb-0 @max-[40rem]:block @max-[40rem]:overflow-hidden @max-[40rem]:rounded-lg @max-[40rem]:border @max-[40rem]:border-ap-line @max-[40rem]:hover:bg-transparent',
              )}
            >
              {shownColumns.map((column) => {
                const cellContent = column.cell(row)
                const content =
                  rowHref && column.id === linkColumnId ? (
                    <Link to={rowHref(row)} className="inline-flex min-h-11 items-center font-semibold text-ap-ink underline-offset-4 hover:underline @max-[40rem]:min-h-0">
                      {cellContent}
                    </Link>
                  ) : (
                    cellContent
                  )
                const common = cn(
                  density === 'compact' && 'py-2',
                  column.align === 'end' && 'text-right tabular-nums @max-[40rem]:text-left',
                  // Tarjeta: etiqueta a la izquierda, valor a la derecha.
                  '@max-[40rem]:grid @max-[40rem]:grid-cols-[minmax(6rem,35%)_1fr] @max-[40rem]:items-center @max-[40rem]:gap-3 @max-[40rem]:border-b-0 @max-[40rem]:px-3 @max-[40rem]:py-2',
                  !column.actions && "@max-[40rem]:before:text-xs @max-[40rem]:before:font-semibold @max-[40rem]:before:text-ap-muted @max-[40rem]:before:content-[attr(data-label)]",
                  column.actions && '@max-[40rem]:grid-cols-1 @max-[40rem]:border-t @max-[40rem]:border-ap-line @max-[40rem]:bg-ap-paper',
                  column.className,
                )
                return column.rowHeader ? (
                  <TableHead
                    key={column.id}
                    scope="row"
                    data-label={column.header}
                    className={cn(
                      'h-auto border-b border-ap-line bg-transparent text-sm font-semibold whitespace-normal text-ap-ink',
                      common,
                      '@max-[40rem]:grid-cols-1 @max-[40rem]:bg-ap-paper @max-[40rem]:before:hidden',
                    )}
                  >
                    {content}
                  </TableHead>
                ) : (
                  <TableCell key={column.id} data-label={column.header} className={common}>
                    {content}
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
  )
}
