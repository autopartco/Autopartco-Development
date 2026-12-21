import { useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { Columns3Icon } from 'lucide-react'
import { DataTableHead } from '@/components/common/data-table-head'
import { DataTablePagination } from '@/components/common/data-table-pagination'
import { DataTableRows } from '@/components/common/data-table-rows'
import {
  collator,
  INTERACTIVE,
  LONG_TABLE_ROWS,
  MAX_COLUMNS,
  readHidden,
  type DataColumn,
  type DataTableProps,
} from '@/components/common/data-table-types'
import { RowActions } from '@/components/common/row-actions'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Table } from '@/components/ui/table'
import { cn } from '@/lib/utils'

export type { DataColumn }

/**
 * Tabla de datos accesible: `caption`, `th scope`, `aria-sort` y orden en el cliente.
 * Por debajo de 40rem de ancho (del contenedor, no de la pantalla) cada fila pasa a tarjeta y
 * cada celda muestra su encabezado; el scroll horizontal es alcanzable con teclado.
 */
export function DataTable<T>({
  caption,
  columns: allColumns,
  rows,
  getRowId,
  defaultSort,
  className,
  pageSize,
  onRowClick,
  columnsStorageKey,
  columnsMenuContainer,
  rowHref,
  rowActions,
  rowLabel,
  density = 'comfortable',
  stickyHeader = true,
}: DataTableProps<T>) {
  const navigate = useNavigate()
  const [overrides, setOverrides] = useState(() => readHidden(columnsStorageKey))
  const regionRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLTableElement>(null)
  // ¿La tabla es más ancha que su contenedor? Solo entonces hace falta scroll horizontal, que rompe el `sticky`
  // respecto a la ventana. Si cabe, el contenedor recorta sin ser área de scroll y el encabezado se fija bajo la barra.
  const [overflowing, setOverflowing] = useState(false)
  // ¿Algún ancestro es área de scroll vertical propia (no la ventana)? Entonces el offset `top-28` (barra del portal)
  // no aplica: el encabezado flotaría a 112 px dentro de ese contenedor y alargaría su scroll.
  const [nestedScroll, setNestedScroll] = useState(false)
  useLayoutEffect(() => {
    const region = regionRef.current
    const table = tableRef.current
    if (!region || !table) return
    let ancestor = region.parentElement
    let nested = false
    while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
      if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(ancestor).overflowY)) {
        nested = true
        break
      }
      ancestor = ancestor.parentElement
    }
    setNestedScroll(nested)
    const measure = () => setOverflowing(table.offsetWidth > region.clientWidth + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(region)
    observer.observe(table)
    return () => observer.disconnect()
  }, [])
  const configurable = allColumns.length > MAX_COLUMNS
  const isVisible = (column: DataColumn<T>) => column.rowHeader || column.actions || !configurable ? true : !(overrides[column.id] ?? column.defaultHidden ?? false)
  const columns = useMemo(
    () => allColumns.filter((column) => (column.rowHeader || column.actions || !configurable ? true : !(overrides[column.id] ?? column.defaultHidden ?? false))),
    [allColumns, configurable, overrides],
  )
  const shownWith = (column: DataColumn<T>, hidden: Record<string, boolean>) =>
    column.rowHeader || column.actions || !configurable ? true : !(hidden[column.id] ?? column.defaultHidden ?? false)
  // El orden inicial no puede apuntar a una columna oculta (por defecto o por lo guardado).
  const [sort, setSort] = useState(() => {
    const target = defaultSort && allColumns.find((column) => column.id === defaultSort.columnId)
    return target && shownWith(target, overrides) ? defaultSort : undefined
  })
  const [page, setPage] = useState(0)
  const captionId = useId()

  const sorted = useMemo(() => {
    const column = columns.find((candidate) => candidate.id === sort?.columnId)
    if (!column?.sortValue || !sort) return rows
    const value = column.sortValue
    const factor = sort.direction === 'asc' ? 1 : -1
    return rows.toSorted((a, b) => {
      const left = value(a)
      const right = value(b)
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor
      return collator.compare(String(left), String(right)) * factor
    })
  }, [columns, rows, sort])

  const pages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1
  const current = Math.min(page, pages - 1)
  const visible = pageSize ? sorted.slice(current * pageSize, (current + 1) * pageSize) : sorted

  function toggle(columnId: string) {
    setPage(0)
    setSort((current) =>
      current?.columnId === columnId
        ? { columnId, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { columnId, direction: 'asc' },
    )
  }

  function setColumn(column: DataColumn<T>, shown: boolean) {
    const next = { ...overrides, [column.id]: !shown }
    setOverrides(next)
    if (!shown && sort?.columnId === column.id) {
      const fallback = defaultSort && defaultSort.columnId !== column.id ? allColumns.find((candidate) => candidate.id === defaultSort.columnId) : undefined
      setSort(fallback && shownWith(fallback, next) ? defaultSort : undefined)
      setPage(0)
    }
    if (columnsStorageKey) {
      try {
        window.localStorage.setItem(columnsStorageKey, JSON.stringify(next))
      } catch {
        // Sin almacenamiento disponible: la elección vale solo en esta sesión.
      }
    }
  }

  const shownColumns: DataColumn<T>[] = rowActions
    ? [
        ...columns,
        {
          id: '__acciones',
          header: 'Acciones',
          actions: true,
          align: 'end',
          className: 'w-px whitespace-nowrap',
          cell: (row) => {
            const actions = rowActions(row)
            if (!actions) return null
            return <RowActions label={`Acciones de ${rowLabel ? rowLabel(row) : getRowId(row)}`} actions={actions} />
          },
        },
      ]
    : columns
  const linkColumnId = rowHref ? (shownColumns.find((column) => column.rowHeader) ?? shownColumns.find((column) => !column.actions))?.id : undefined

  function activateRow(event: MouseEvent<HTMLTableRowElement>, row: T) {
    const target = event.target as HTMLElement
    if (event.defaultPrevented || target.closest(INTERACTIVE)) return
    // Clics en menús o diálogos abiertos desde la fila (portales de React): no son de la fila.
    if (!event.currentTarget.contains(target)) return
    // Selección de texto en curso: no navegar.
    if (window.getSelection()?.toString()) return
    if (rowHref) {
      const href = rowHref(row)
      if (event.button === 1 || event.metaKey || event.ctrlKey) window.open(href, '_blank', 'noopener')
      else if (event.button === 0) void navigate(href)
      return
    }
    if (event.button === 0) onRowClick?.(row)
  }
  const clickable = Boolean(rowHref || onRowClick)
  // Con scroll horizontal el encabezado solo puede fijarse dentro del área: se limita su alto, y solo en tablas
  // largas para no crear scrolls anidados en las cortas.
  const innerScroll = stickyHeader && overflowing && visible.length >= LONG_TABLE_ROWS
  const stickyClass = !stickyHeader ? undefined : !overflowing ? (nestedScroll ? 'sticky top-0 z-10' : 'sticky top-28 z-10') : innerScroll ? 'sticky top-0 z-10' : undefined

  const sortedColumn = columns.find((column) => column.id === sort?.columnId)

  const columnsMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md border border-ap-line-strong bg-ap-white px-3 text-sm font-semibold text-ap-graphite ap-transition-colors hover:border-ap-graphite hover:bg-ap-paper data-popup-open:border-ap-graphite data-popup-open:bg-ap-paper">
        <Columns3Icon className="size-4" aria-hidden />
        Columnas
      </DropdownMenuTrigger>
      <DropdownMenuContent aria-label={`Columnas de ${caption}`}>
        {allColumns
          .filter((column) => !column.rowHeader && !column.actions)
          .map((column) => (
            <DropdownMenuCheckboxItem key={column.id} checked={isVisible(column)} onCheckedChange={(checked) => setColumn(column, checked)}>
              {column.header}
            </DropdownMenuCheckboxItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <div className="flex flex-col gap-3">
    {configurable && columnsMenuContainer === undefined ? <div className="flex justify-end">{columnsMenu}</div> : null}
    {configurable && columnsMenuContainer ? createPortal(columnsMenu, columnsMenuContainer) : null}
    <div
      // Región enfocable para poder desplazar con teclado cuando la tabla no cabe.
      ref={regionRef}
      tabIndex={overflowing ? 0 : undefined}
      role="region"
      aria-labelledby={captionId}
      className={cn(
        '@container rounded-xl border border-ap-line bg-ap-white focus-visible:outline-offset-0',
        overflowing ? 'overflow-x-auto' : 'overflow-x-clip',
        innerScroll && 'max-h-[calc(100svh-12rem)] overflow-y-auto overscroll-y-contain',
        className,
      )}
    >
      <Table ref={tableRef} className="@max-[40rem]:block">
        <caption id={captionId} className="sr-only">
          {caption}
        </caption>
        <DataTableHead columns={shownColumns} sort={sort} stickyClass={stickyClass} onSort={toggle} />
        <DataTableRows
          rows={visible}
          columns={shownColumns}
          getRowId={getRowId}
          clickable={clickable}
          rowHref={rowHref}
          linkColumnId={linkColumnId}
          density={density}
          onActivate={activateRow}
        />
      </Table>
      <p className="sr-only" aria-live="polite">
        {sortedColumn ? `Tabla ordenada por ${sortedColumn.header}, ${sort?.direction === 'asc' ? 'ascendente' : 'descendente'}.` : ''}
      </p>
    </div>
    {pageSize && pages > 1 ? (
      <DataTablePagination caption={caption} current={current} pages={pages} pageSize={pageSize} total={sorted.length} onPage={setPage} />
    ) : null}
    </div>
  )
}
