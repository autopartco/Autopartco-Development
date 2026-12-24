import { useId } from 'react'
import { SearchIcon } from 'lucide-react'
import { SEARCH_PARAMS } from '../../lib/search-query'
import {
  SEARCH_LABEL,
  SEARCH_SUBMIT_CLASS,
  searchFieldClass,
  searchFormClass,
  searchIconClass,
  searchInputClass,
  searchPlaceholder,
  type SearchSize,
  type SearchTone,
} from './search-box-classes'

interface StaticSearchBoxProps {
  className?: string
  tone?: SearchTone
  size?: SearchSize
  /** Caja de la cabecera: texto de ayuda corto. La pista del atajo "/" no se muestra: sin JavaScript no funciona. */
  shortcut?: boolean
}

/**
 * Buscador sin JavaScript para la carcasa del build (ADR 0014): un `<form action="/buscar">` normal que funciona antes
 * de que cargue la app. Mismo marco que `SearchBox` (`search-box-classes.ts`).
 */
export function StaticSearchBox({ className, tone = 'light', size = 'md', shortcut }: StaticSearchBoxProps) {
  const uid = useId()
  return (
    <form role="search" action="/buscar" method="get" className={searchFormClass(className)}>
      <div className={searchFieldClass(size, tone)}>
        <label htmlFor={`${uid}-input`} className="sr-only">
          {SEARCH_LABEL}
        </label>
        <SearchIcon className={searchIconClass(tone)} aria-hidden />
        <input
          id={`${uid}-input`}
          name={SEARCH_PARAMS.q}
          type="text"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder={searchPlaceholder(shortcut)}
          className={searchInputClass(tone)}
        />
        <button type="submit" aria-label="Buscar" className={SEARCH_SUBMIT_CLASS}>
          <SearchIcon className="size-[18px]" aria-hidden />
        </button>
      </div>
    </form>
  )
}
