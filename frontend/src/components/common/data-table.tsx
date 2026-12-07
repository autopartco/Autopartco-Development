import { useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router'
import { ArrowDownIcon, Columns3Icon, ArrowUpDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, MoreHorizontalIcon } from 'lucide-react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

export interface DataColumn<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  /** Celda que nombra la fila (`th scope="row"`). Una por tabla, normalmente la primera. */
  rowHeader?: boolean
  /** Con valor de orden, el encabezado es un botón que ordena en el cliente. */
  sortValue?: (row: T) => string | number
  align?: 'start' | 'end'
  /** Columna de acciones: el encabezado se oculta visualmente pero se lee. */
  actions?: boolean
  className?: string
  /** Oculta la columna al inicio; con más de 7 columnas el usuario la activa desde «Columnas». */
  defaultHidden?: boolean
}

interface DataTableProps<T> {
  /** Nombre de la tabla: lo leen los lectores de pantalla. */
  caption: string
  columns: DataColumn<T>[]
  rows: T[]
  getRowId: (row: T) => string
  defaultSort?: { columnId: string; direction: 'asc' | 'desc' }
  className?: string
  /** Con valor, la tabla pagina en el cliente (controles «Anterior / Siguiente» bajo la tabla). */
  pageSize?: number
  /**
   * Fila completa clicable (ratón/tacto). No sustituye al enlace de la fila: el destino accesible
   * por teclado debe seguir siendo un `<a>` dentro de la fila. Los clics en enlaces, botones y
   * campos de la fila no la activan.
   */
  onRowClick?: (row: T) => void
  /** Clave de `localStorage` donde se recuerdan las columnas elegidas en «Columnas». */
  columnsStorageKey?: string
  /**
   * Con valor, el selector «Columnas» se pinta dentro de este nodo (p. ej. al final de la `FilterBar`) en lugar
   * de encima de la tabla. `null` = nodo aún no montado: no se pinta. Sin la prop, comportamiento por defecto.
   */
  columnsMenuContainer?: HTMLElement | null
  /**
   * Fila navegable: la primera celda (la de `rowHeader`, o la primera visible) se envuelve en un enlace real a este
   * destino y el resto de la fila también navega (clic central o Ctrl/Cmd abren pestaña nueva). Sustituye a
   * `onRowClick` cuando el clic lleva a un detalle; esa celda no debe traer ya su propio enlace.
   */
  rowHref?: (row: T) => string
  /** Elementos `DropdownMenuItem` del menú «⋯» de la fila, en una última columna. `null` = fila sin acciones. */
  rowActions?: (row: T) => ReactNode
  /** Nombre del registro para «Acciones de <registro>». Por defecto, el id de la fila. */
  rowLabel?: (row: T) => string
  /** `compact`: filas de 40 px. Por defecto `comfortable`. */
  density?: 'comfortable' | 'compact'
  /**
   * Encabezado fijo al desplazar. Por defecto `true`. Si la tabla cabe a lo ancho, queda fijo bajo la barra del
   * portal; si necesita scroll horizontal y es larga, se desplaza dentro de su propia área con alto máximo.
   */
  stickyHeader?: boolean
}

/** Con más columnas que esto aparece el selector «Columnas». */
const MAX_COLUMNS = 7

function readHidden(key: string | undefined): Record<string, boolean> {
  if (!key) return {}
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

const INTERACTIVE = 'a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[data-row-click-ignore]'

/** Filas a partir de las cuales una tabla con scroll horizontal se desplaza también en vertical dentro de su área. */
const LONG_TABLE_ROWS = 12

const collator = new Intl.Collator('es-CO', { numeric: true, sensitivity: 'base' })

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
          className: 'w-14',
          cell: (row) => {
            const items = rowActions(row)
            if (!items) return null
            return (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`Acciones de ${rowLabel ? rowLabel(row) : getRowId(row)}`}
                  className="inline-flex size-10 items-center justify-center rounded-md text-ap-graphite ap-transition-colors hover:bg-ap-white hover:text-ap-ink data-popup-open:bg-ap-white pointer-coarse:size-11"
                >
                  <MoreHorizontalIcon className="size-5" aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent>{items}</DropdownMenuContent>
              </DropdownMenu>
            )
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
                      onClick={() => toggle(column.id)}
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
        <TableBody className="@max-[40rem]:block @max-[40rem]:space-y-3 @max-[40rem]:p-3">
          {visible.map((row) => (
            <TableRow
              key={getRowId(row)}
              onClick={clickable ? (event) => activateRow(event, row) : undefined}
              onAuxClick={rowHref ? (event) => activateRow(event, row) : undefined}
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
      </Table>
      <p className="sr-only" aria-live="polite">
        {sortedColumn ? `Tabla ordenada por ${sortedColumn.header}, ${sort?.direction === 'asc' ? 'ascendente' : 'descendente'}.` : ''}
      </p>
    </div>
    {pageSize && pages > 1 ? (
      <nav aria-label={`Paginación: ${caption}`} className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p role="status" className="text-ap-muted tabular-nums">
          Mostrando {current * pageSize + 1}–{Math.min((current + 1) * pageSize, sorted.length)} de {sorted.length}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage(current - 1)}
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
            onClick={() => setPage(current + 1)}
            disabled={current >= pages - 1}
            className="inline-flex h-11 items-center gap-1 rounded-md border border-input bg-ap-white px-3 font-semibold text-ap-graphite transition-colors hover:border-ap-graphite hover:bg-ap-paper disabled:pointer-events-none disabled:opacity-50"
          >
            Siguiente
            <ChevronRightIcon className="size-4" aria-hidden />
          </button>
        </div>
      </nav>
    ) : null}
    </div>
  )
}
