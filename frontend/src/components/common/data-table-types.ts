import type { ReactNode } from 'react'
import type { RowAction } from '@/components/common/row-actions'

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


export interface DataTableProps<T> {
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
  /** Acciones de la fila en una última columna (`RowActions`: botones con 1–2, menú «⋯» con 3 o más). `null` = fila sin acciones. */
  rowActions?: (row: T) => (RowAction | false | null | undefined)[] | null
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
export const MAX_COLUMNS = 7

export function readHidden(key: string | undefined): Record<string, boolean> {
  if (!key) return {}
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

export const INTERACTIVE = 'a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[data-row-click-ignore]'

/** Filas a partir de las cuales una tabla con scroll horizontal se desplaza también en vertical dentro de su área. */
export const LONG_TABLE_ROWS = 12

export const collator = new Intl.Collator('es-CO', { numeric: true, sensitivity: 'base' })
