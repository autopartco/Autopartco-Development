import { cn } from '@/lib/utils'

/**
 * Marco visual del buscador, compartido por `SearchBox` (interactivo) y `StaticSearchBox` (carcasa del build, ADR 0014).
 * Las dos versiones deben medir igual: cualquier cambio de alto, borde o relleno se hace aquí.
 */
export type SearchTone = 'light' | 'dark'
export type SearchSize = 'md' | 'lg'

export const SEARCH_LABEL = 'Buscar repuestos, servicios o tiendas'

export function searchFormClass(className?: string) {
  return cn('relative w-full min-w-0', className)
}

export function searchFieldClass(size: SearchSize, tone: SearchTone) {
  return cn(
    'group group/search flex w-full min-w-0 items-center overflow-hidden rounded-md border transition-[background-color,border-color,box-shadow] duration-200 ease-ap-out',
    size === 'lg' ? 'h-14' : 'h-11 xl:h-10',
    tone === 'dark'
      ? 'border-white/15 bg-white/10 hover:bg-white/15 has-[input:focus]:border-ap-red-on-dark has-[input:focus]:bg-white has-[input:focus]:ring-2 has-[input:focus]:ring-ap-red-on-dark has-[input:focus]:hover:bg-white'
      : 'border-input bg-ap-white has-[input:focus]:border-ap-red has-[input:focus]:ring-2 has-[input:focus]:ring-ap-red',
  )
}

export function searchIconClass(tone: SearchTone) {
  return cn(
    'ap-search-icon pointer-events-none ml-3.5 size-4 shrink-0',
    tone === 'dark' ? 'text-ap-on-dark-muted group-focus-within:text-muted-foreground' : 'text-muted-foreground',
  )
}

export function searchInputClass(tone: SearchTone) {
  return cn(
    'h-full min-w-0 flex-1 appearance-none bg-transparent px-2.5 text-base text-ellipsis outline-none sm:text-sm',
    tone === 'dark'
      ? 'text-white placeholder:text-ap-on-dark-muted focus:text-foreground focus:placeholder:text-muted-foreground'
      : 'text-foreground placeholder:text-muted-foreground',
  )
}

export function searchPlaceholder(shortcut?: boolean) {
  return shortcut ? 'Buscar' : 'Busca repuestos, servicios o tiendas'
}

export const SEARCH_SHORTCUT_CLASS =
  'mr-2 hidden h-5 min-w-5 items-center justify-center rounded border border-white/20 px-1 font-mono text-xs text-ap-on-dark-muted group-focus-within:hidden xl:inline-flex'

export const SEARCH_SUBMIT_CLASS =
  'grid h-full w-12 shrink-0 place-items-center bg-primary text-primary-foreground transition-colors [--focus:var(--color-ap-red-hover)] hover:bg-ap-red-hover focus-visible:-outline-offset-2!'
