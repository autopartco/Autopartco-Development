import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { LoaderCircleIcon, SearchIcon, XIcon } from 'lucide-react'
import { useMapArea } from '@/features/location/hooks'
import { cn } from '@/lib/utils'
import { servicePath, servicesCategoryPath } from '@/features/services/lib/paths'
import { useSearchSuggestions } from '../../hooks'
import { productPath, storePath } from '../../lib/paths'
import { SEARCH_PARAMS } from '../../lib/search-query'
import { buildOptions, isTyping, type Option } from './search-box-options'
import { SuggestionList } from './suggestion-list'

interface SearchBoxProps {
  className?: string
  /** `dark`: dentro de la cabecera carbón (cápsula translúcida que se aclara al enfocar). */
  tone?: 'light' | 'dark'
  autoFocus?: boolean
  /** Activa el atajo "/" para enfocar el campo (solo una caja por página: la de la cabecera). */
  shortcut?: boolean
  /** `lg`: caja grande del inicio (alto 56 px). */
  size?: 'md' | 'lg'
  /** Vehículo elegido al lado de la caja (inicio): se añade a la URL de `/buscar`. */
  vehicle?: { makeId?: string; modelId?: string; versionId?: string }
}

export function SearchBox({ className, tone = 'light', autoFocus, shortcut, size = 'md', vehicle }: SearchBoxProps) {
  const uid = useId()
  const listId = `${uid}-list`
  const optionId = (index: number) => `${uid}-opt-${index}`
  const containerRef = useRef<HTMLFormElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const area = useMapArea()

  const onResults = location.pathname === '/buscar'
  const currentQuery = onResults ? (searchParams.get(SEARCH_PARAMS.q) ?? '') : ''
  const [value, setValue] = useState(currentQuery)
  // La búsqueda de la URL manda (atrás/adelante, filtros): el campo se reinicia cuando cambia.
  const [syncedQuery, setSyncedQuery] = useState(currentQuery)
  if (syncedQuery !== currentQuery) {
    setSyncedQuery(currentQuery)
    setValue(currentQuery)
  }

  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const near = area.precision === 'exact' ? area.user : undefined
  const suggestions = useSearchSuggestions(value, near, open)

  const options = useMemo<Option[]>(() => buildOptions(suggestions.data), [suggestions.data])

  const expanded = open && value.trim().length >= 2
  const showList = expanded && options.length > 0
  const activeIndex = showList && active < options.length ? active : -1

  useEffect(() => {
    if (!shortcut) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
      if (isTyping(event.target)) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [shortcut])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  function search(text: string) {
    const query = text.trim()
    const params = onResults ? new URLSearchParams(searchParams) : new URLSearchParams()
    params.delete(SEARCH_PARAMS.page)
    // Una búsqueda nueva vuelve a interpretar el texto.
    params.delete(SEARCH_PARAMS.interpret)
    if (query) params.set(SEARCH_PARAMS.q, query)
    else params.delete(SEARCH_PARAMS.q)
    if (vehicle?.makeId) {
      params.set(SEARCH_PARAMS.makeId, vehicle.makeId)
      if (vehicle.modelId) params.set(SEARCH_PARAMS.modelId, vehicle.modelId)
      if (vehicle.modelId && vehicle.versionId) params.set(SEARCH_PARAMS.versionId, vehicle.versionId)
    }
    const qs = params.toString()
    setOpen(false)
    navigate(qs ? `/buscar?${qs}` : '/buscar')
  }

  function choose(option: Option) {
    setOpen(false)
    if (option.type === 'product') {
      navigate(productPath(option.productId))
      return
    }
    if (option.type === 'service') {
      navigate(servicePath(option.serviceId))
      return
    }
    if (option.type === 'store') {
      navigate(storePath(option.storeId))
      return
    }
    if (option.type === 'serviceCategory') {
      navigate(servicesCategoryPath(option.category))
      return
    }
    setValue(option.term)
    search(option.term)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const option = activeIndex >= 0 ? options[activeIndex] : undefined
    if (option) choose(option)
    else search(value)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!expanded) {
        setOpen(true)
        return
      }
      if (options.length === 0) return
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((current) => {
        const from = current >= options.length ? -1 : current
        // Posiciones -1 (ninguna) … n-1, de forma circular.
        return ((from + 1 + step + options.length + 1) % (options.length + 1)) - 1
      })
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault()
        setOpen(false)
        setActive(-1)
      }
    } else if (event.key === 'Tab') {
      setOpen(false)
    } else if (event.key === 'Home' && showList && activeIndex >= 0) {
      event.preventDefault()
      setActive(0)
    } else if (event.key === 'End' && showList && activeIndex >= 0) {
      event.preventDefault()
      setActive(options.length - 1)
    }
  }

  const dark = tone === 'dark'
  let status = ''
  if (expanded) {
    if (suggestions.loading) status = 'Buscando sugerencias…'
    else if (options.length > 0) status = `${options.length} ${options.length === 1 ? 'sugerencia' : 'sugerencias'}. Usa las flechas para recorrerlas.`
  }

  return (
    <form ref={containerRef} role="search" onSubmit={handleSubmit} className={cn('relative w-full min-w-0', className)}>
      <div
        className={cn(
          'group group/search flex w-full min-w-0 items-center overflow-hidden rounded-md border transition-[background-color,border-color,box-shadow] duration-200 ease-ap-out',
          size === 'lg' ? 'h-14' : 'h-11 xl:h-10',
          dark
            ? 'border-white/15 bg-white/10 hover:bg-white/15 has-[input:focus]:border-ap-red-on-dark has-[input:focus]:bg-white has-[input:focus]:ring-2 has-[input:focus]:ring-ap-red-on-dark has-[input:focus]:hover:bg-white'
            : 'border-input bg-ap-white has-[input:focus]:border-ap-red has-[input:focus]:ring-2 has-[input:focus]:ring-ap-red',
        )}
      >
        <label htmlFor={`${uid}-input`} className="sr-only">
          Buscar repuestos, servicios o tiendas
        </label>
        <SearchIcon
          className={cn(
            'ap-search-icon pointer-events-none ml-3.5 size-4 shrink-0',
            dark ? 'text-ap-on-dark-muted group-focus-within:text-muted-foreground' : 'text-muted-foreground',
          )}
          aria-hidden
        />
        <input
          ref={inputRef}
          id={`${uid}-input`}
          name="q"
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setActive(-1)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder={shortcut ? 'Buscar' : 'Busca repuestos, servicios o tiendas'}
          className={cn(
            'h-full min-w-0 flex-1 appearance-none bg-transparent px-2.5 text-base text-ellipsis outline-none sm:text-sm',
            dark
              ? 'text-white placeholder:text-ap-on-dark-muted focus:text-foreground focus:placeholder:text-muted-foreground'
              : 'text-foreground placeholder:text-muted-foreground',
          )}
        />
        {suggestions.loading && expanded ? (
          <LoaderCircleIcon className="mr-2 size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
        ) : null}
        {value ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            onClick={() => {
              setValue('')
              setActive(-1)
              inputRef.current?.focus()
            }}
            className={cn(
              'grid size-11 shrink-0 place-items-center rounded-md transition-colors [--focus:var(--color-ap-red)] focus-visible:-outline-offset-2! xl:size-10',
              dark
                ? 'text-ap-on-dark-muted hover:text-white group-focus-within:text-muted-foreground group-focus-within:hover:text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <XIcon className="size-4" aria-hidden />
          </button>
        ) : shortcut ? (
          <kbd
            aria-hidden
            className="mr-2 hidden h-5 min-w-5 items-center justify-center rounded border border-white/20 px-1 font-mono text-xs text-ap-on-dark-muted group-focus-within:hidden xl:inline-flex"
          >
            /
          </kbd>
        ) : null}
        <button
          type="submit"
          aria-label="Buscar"
          className="grid h-full w-12 shrink-0 place-items-center bg-primary text-primary-foreground transition-colors [--focus:var(--color-ap-red-hover)] hover:bg-ap-red-hover focus-visible:-outline-offset-2!"
        >
          <SearchIcon className="size-[18px]" aria-hidden />
        </button>
      </div>

      <p role="status" className="sr-only">
        {status}
      </p>

      <SuggestionList
        listId={listId}
        visible={showList}
        options={options}
        activeIndex={activeIndex}
        optionId={optionId}
        onChoose={choose}
      />
    </form>
  )
}
