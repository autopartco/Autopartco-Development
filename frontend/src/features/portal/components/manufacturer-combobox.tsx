import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import { CheckIcon, ChevronDownIcon, PlusIcon } from 'lucide-react'
import { FieldShell } from '@/components/common/form-fields'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getProductService } from '../api/product-service'
import type { StoreManufacturer } from '../api/types'

/** Fabricante elegido: uno existente (`id`) o uno nuevo local (`newName`) que viaja con el producto. */
export interface ManufacturerChoice {
  id: string
  newName: string
  /** El usuario confirmó que el nombre nuevo no es ninguno de los parecidos. */
  confirmed: boolean
}

interface ManufacturerComboboxProps {
  id: string
  storeId: string
  /** Fabricantes iniciales (`GET /manufacturers`): aprobados y pendientes propios. */
  options: StoreManufacturer[]
  value: ManufacturerChoice
  onChange: (choice: ManufacturerChoice) => void
  onBlur?: () => void
  label?: string
  hint?: string
  /** Ayuda larga en un «?» junto a la etiqueta (ver `FieldShell`). */
  helpHint?: string
  error?: string
  required?: boolean
  disabled?: boolean
}

interface Opt {
  value: string
  text: string
  approved: boolean
  isNew?: boolean
  /** Fila «Agregar “texto”»: no es un fabricante, dispara la comprobación de parecidos. */
  create?: boolean
}

interface Similar {
  name: string
  suggestions: { id: string; name: string }[]
}

const NEW_PREFIX = 'new:'
const CREATE_PREFIX = 'create:'
const SIMILAR_FROM = 0.6
const MAX_OPTIONS = 50
const LOAD_DELAY_MS = 250
const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const cleanName = (value: string) => value.trim().replace(/\s+/g, ' ')
const toOpt = (item: StoreManufacturer): Opt => ({ value: item.id, text: item.name, approved: item.approved })
const newOpt = (name: string): Opt => ({ value: NEW_PREFIX + name, text: name, approved: false, isNew: true })
const choiceKey = (choice: ManufacturerChoice) => choice.id || (choice.newName ? NEW_PREFIX + choice.newName : '')

/** Coincidencia sin acentos ni mayúsculas; lo que devuelve el servidor (errores ortográficos) también cuenta. */
function score(item: Opt, query: string, remote: Set<string> | undefined): number {
  if (!query) return 1
  const text = normalize(item.text)
  if (text === query) return 4
  if (text.startsWith(query)) return 3
  const tokens = query.split(' ').filter(Boolean)
  if (tokens.length > 0 && tokens.every((token) => text.includes(token))) return 2
  return remote?.has(item.value) ? 1 : 0
}

function OptionLabel({ item }: { item: Opt }) {
  return (
    <>
      <span className="min-w-0 flex-1 truncate">{item.text}</span>
      {item.isNew ? (
        <Badge variant="warning">Nuevo · pendiente de revisión</Badge>
      ) : item.approved ? null : (
        <Badge variant="neutral">Pendiente de revisión</Badge>
      )}
    </>
  )
}

/**
 * Selector de fabricante con búsqueda (Base UI Combobox). No escribe nada en el servidor: «Agregar “texto”» deja un
 * fabricante nuevo como valor local (`newName`) que viaja con el envío final del producto. Antes consulta la
 * búsqueda (solo lectura) y, si hay nombres parecidos, pregunta «¿Quisiste decir…?»; «No, crear» marca `confirmed`
 * localmente.
 */
export function ManufacturerCombobox({ id, storeId, options, value, onChange, onBlur, label = 'Fabricante', hint, helpHint, error, required, disabled }: ManufacturerComboboxProps) {
  const [inputValue, setInputValue] = useState('')
  /** Fabricantes que trajo la búsqueda del servidor (además de `options`). */
  const [fetched, setFetched] = useState<Record<string, Opt>>({})
  /** Por consulta normalizada: ids que el servidor considera coincidencia (errores ortográficos incluidos). */
  const [remote, setRemote] = useState<Record<string, Set<string>>>({})
  const [loading, setLoading] = useState(false)
  const [similar, setSimilar] = useState<Similar>()
  const [checking, setChecking] = useState(false)
  const similarRef = useRef<HTMLDivElement>(null)
  const confirmedNames = useRef(new Set<string>())
  const titleId = useId()

  // Si el valor local ya estaba confirmado (volver a este paso), se recuerda.
  useEffect(() => {
    if (value.newName && value.confirmed) confirmedNames.current.add(normalize(value.newName))
  }, [value.newName, value.confirmed])

  const known = useMemo(() => {
    const map = new Map<string, Opt>()
    for (const item of Object.values(fetched)) map.set(item.value, item)
    for (const item of options) map.set(item.id, toOpt(item))
    if (value.newName) map.set(NEW_PREFIX + value.newName, newOpt(value.newName))
    return map
  }, [fetched, options, value.newName])

  const selected = known.get(choiceKey(value)) ?? null
  // Valor que llega desde fuera (borrador cargado, volver a este paso): el campo muestra su nombre.
  const selectedText = selected?.text ?? ''
  const [shownText, setShownText] = useState<string | undefined>(undefined)
  if (shownText !== selectedText) {
    setShownText(selectedText)
    setInputValue(selectedText)
  }
  // Mientras no se escribe, el campo muestra el fabricante elegido; Base UI lo sincroniza al elegir.
  const typing = inputValue !== (selected?.text ?? '')
  const query = typing ? normalize(inputValue) : ''

  const items = useMemo(() => {
    const matches = [...known.values()]
      .map((item) => ({ item, rank: score(item, query, remote[query]) }))
      .filter((entry) => entry.rank > 0)
      .sort((a, b) => b.rank - a.rank || a.item.text.localeCompare(b.item.text, 'es'))
      .slice(0, MAX_OPTIONS)
      .map((entry) => entry.item)
    const name = cleanName(inputValue)
    const canCreate = typing && name.length >= 2 && name.length <= 100 && !matches.some((item) => normalize(item.text) === normalize(name))
    return canCreate ? [...matches, { value: CREATE_PREFIX + name, text: name, approved: false, create: true }] : matches
  }, [known, query, remote, inputValue, typing])

  // Búsqueda aproximada en el servidor a partir de 2 caracteres, con una pausa para no consultar por cada tecla.
  useEffect(() => {
    if (query.length < 2 || remote[query]) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      setLoading(true)
      getProductService()
        .then((service) => service.searchManufacturers(storeId, query))
        .then((results) => {
          if (cancelled) return
          setFetched((current) => ({ ...current, ...Object.fromEntries(results.map((item) => [item.id, toOpt(item)])) }))
          setRemote((current) => ({ ...current, [query]: new Set(results.map((item) => item.id)) }))
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, LOAD_DELAY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, remote, storeId])

  useEffect(() => {
    if (similar) similarRef.current?.focus()
  }, [similar])

  function commit(item: Opt) {
    setSimilar(undefined)
    setInputValue(item.text)
    if (item.isNew) onChange({ id: '', newName: item.text, confirmed: confirmedNames.current.has(normalize(item.text)) })
    else onChange({ id: item.value, newName: '', confirmed: false })
  }

  /** Solo lectura: consulta parecidos y deja el nombre nuevo como valor local. */
  function create(name: string) {
    const exact = [...known.values()].find((item) => normalize(item.text) === normalize(name))
    if (exact) return commit(exact)
    setSimilar(undefined)
    setChecking(true)
    getProductService()
      .then((service) => service.searchManufacturers(storeId, name))
      .then((results) => {
        const match = results.find((item) => normalize(item.name) === normalize(name))
        if (match) {
          setFetched((current) => ({ ...current, [match.id]: toOpt(match) }))
          return commit(toOpt(match))
        }
        const suggestions = results
          .filter((item) => item.similarity >= SIMILAR_FROM)
          .map(({ id: suggestionId, name: suggestionName }) => ({ id: suggestionId, name: suggestionName }))
        if (suggestions.length === 0) return commit(newOpt(name))
        setInputValue(selected?.text ?? '')
        setSimilar({ name, suggestions })
      })
      // Si la búsqueda falla, se deja como nuevo: el servidor vuelve a comprobar parecidos al enviar.
      .catch(() => commit(newOpt(name)))
      .finally(() => setChecking(false))
  }

  function handleBlur() {
    // Lo escrito coincide exacto con uno existente: se selecciona en lugar de perderse.
    const typed = cleanName(inputValue)
    if (typing && typed) {
      const exact = [...known.values()].find((item) => normalize(item.text) === normalize(typed))
      if (exact && exact.value !== selected?.value) commit(exact)
      else setInputValue(selected?.text ?? '')
    }
    onBlur?.()
  }

  const name = cleanName(inputValue)
  const emptyText = loading ? 'Buscando…' : name ? `Sin coincidencias para “${name}”.` : 'Sin fabricantes todavía.'

  return (
    <FieldShell id={id} label={label} hint={hint} helpHint={helpHint} error={error}>
      {(describedBy) => (
        <>
          <ComboboxPrimitive.Root<Opt>
            items={items}
            filteredItems={items}
            value={selected}
            onValueChange={(next) => {
              if (!next) return
              if (next.create) create(next.text)
              else commit(next)
            }}
            inputValue={inputValue}
            onInputValueChange={(next) => setInputValue(next)}
            isItemEqualToValue={(item, current) => item.value === current.value}
            itemToStringLabel={(item) => (item.create ? '' : item.text)}
            disabled={disabled || checking}
            required={required}
            autoHighlight
          >
            <ComboboxPrimitive.InputGroup className="relative flex w-full items-center">
              <ComboboxPrimitive.Input
                id={id}
                placeholder="Busca o agrega"
                autoComplete="off"
                onBlur={handleBlur}
                aria-invalid={error ? true : undefined}
                aria-required={required || undefined}
                aria-describedby={describedBy}
                className="h-11 w-full min-w-0 truncate rounded-md border border-input bg-ap-white py-2 pr-10 pl-3 text-base text-ap-ink ap-transition-colors outline-none placeholder:text-ap-muted hover:border-ap-graphite focus-visible:border-ap-graphite disabled:cursor-not-allowed disabled:bg-ap-paper disabled:opacity-60 aria-invalid:border-ap-danger sm:text-sm"
              />
              <ComboboxPrimitive.Trigger
                aria-label="Mostrar fabricantes"
                tabIndex={-1}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground outline-none disabled:pointer-events-none"
              >
                <ChevronDownIcon className="size-4" aria-hidden />
              </ComboboxPrimitive.Trigger>
            </ComboboxPrimitive.InputGroup>
            <ComboboxPrimitive.Portal>
              <ComboboxPrimitive.Positioner sideOffset={4} align="start" className="isolate z-50">
                <ComboboxPrimitive.Popup className="relative isolate z-50 flex max-h-(--available-height) w-max max-w-[min(24rem,var(--available-width))] min-w-(--anchor-width) origin-(--transform-origin) flex-col overflow-hidden rounded-xl border border-ap-line bg-popover p-1 text-popover-foreground shadow-overlay ap-popup">
                  <ComboboxPrimitive.Empty className="px-3 py-3 text-sm text-ap-muted empty:hidden">{emptyText}</ComboboxPrimitive.Empty>
                  <ComboboxPrimitive.List className="max-h-72 min-h-0 overflow-y-auto overscroll-contain">
                    {(item: Opt) => (
                      <ComboboxPrimitive.Item
                        key={item.value}
                        value={item}
                        className="relative flex min-h-9 w-full cursor-default items-center gap-2 rounded-md py-1 pr-8 pl-2 text-sm outline-hidden select-none pointer-coarse:min-h-11 data-highlighted:bg-ap-paper data-selected:font-semibold"
                      >
                        {item.create ? (
                          <>
                            <PlusIcon className="size-4 shrink-0 text-ap-muted" aria-hidden />
                            <span className="min-w-0 flex-1 break-words">Agregar “{item.text}”</span>
                          </>
                        ) : (
                          <OptionLabel item={item} />
                        )}
                        <ComboboxPrimitive.ItemIndicator render={<span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />}>
                          <CheckIcon className="size-4" aria-hidden />
                        </ComboboxPrimitive.ItemIndicator>
                      </ComboboxPrimitive.Item>
                    )}
                  </ComboboxPrimitive.List>
                  {loading && items.length > 0 ? (
                    <p role="status" className="px-3 py-2 text-xs text-ap-muted">
                      Buscando…
                    </p>
                  ) : null}
                </ComboboxPrimitive.Popup>
              </ComboboxPrimitive.Positioner>
            </ComboboxPrimitive.Portal>
          </ComboboxPrimitive.Root>
          {checking ? (
            <p role="status" className="text-sm text-ap-muted">
              Comprobando nombres parecidos…
            </p>
          ) : null}
          {value.newName && !similar ? (
            <p className="text-sm text-ap-muted">
              “{value.newName}” es un fabricante nuevo: se crea al guardar el producto y queda pendiente de revisión.
            </p>
          ) : null}
          {similar ? (
            <div ref={similarRef} tabIndex={-1} role="group" aria-labelledby={titleId} className="flex flex-col gap-2 rounded-md border border-ap-warning/40 bg-ap-warning-soft p-4 outline-none">
              <p id={titleId} className="text-sm font-semibold text-ap-ink">
                ¿Quisiste decir…?
              </p>
              <p className="text-sm text-ap-muted">Ya existen fabricantes con un nombre parecido a “{similar.name}”. Elige uno para no duplicarlo.</p>
              <div className="flex flex-wrap gap-2">
                {similar.suggestions.map((suggestion) => (
                  <Button
                    key={suggestion.id}
                    type="button"
                    variant="outline"
                    className="h-11 px-4"
                    onClick={() => {
                      const item = known.get(suggestion.id) ?? { value: suggestion.id, text: suggestion.name, approved: true }
                      setFetched((current) => ({ ...current, [item.value]: item }))
                      commit(item)
                    }}
                  >
                    {suggestion.name}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 px-4"
                  onClick={() => {
                    confirmedNames.current.add(normalize(similar.name))
                    commit(newOpt(similar.name))
                  }}
                >
                  No, crear “{similar.name}”
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </FieldShell>
  )
}
