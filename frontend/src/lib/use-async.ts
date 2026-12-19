import { useCallback, useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'
import { forgetSharedGets } from './api'

/** Tiempo que un resultado se sirve sin volver al servidor; pasado, se muestra mientras se recarga en segundo plano. */
export const ASYNC_TTL_MS = 5 * 60_000
/** Claves guardadas como máximo; al pasarse se descartan las usadas hace más tiempo. */
export const ASYNC_MAX_ENTRIES = 150

/** Carga que recibe la señal para cancelar la petición cuando ya nadie la espera. */
export type AsyncFetcher<T> = (signal: AbortSignal) => Promise<T>

/** Resultados ya resueltos por clave, en orden de uso (el primero es el menos reciente). */
const resolved = new Map<string, { data: unknown; storedAt: number }>()

interface Inflight {
  promise: Promise<unknown>
  controller: AbortController
  /** Pantallas montadas que esperan esta carga; una precarga no cuenta. */
  waiting: number
}

/** Peticiones en curso por clave, para deduplicar llamadas simultáneas. */
const inflight = new Map<string, Inflight>()

/**
 * Claves cuyos datos llevan tokens de anuncio de un solo uso (inicio y anuncios): nunca se reutilizan
 * entre montajes, cada pantalla que los monta los pide de nuevo.
 */
const VOLATILE_KEY_PREFIXES = ['home:', 'ads:']

function isVolatile(key: string, data: unknown): boolean {
  if (VOLATILE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) return true
  // Búsquedas con anuncios patrocinados (`sponsored` no vacío).
  const sponsored = data && typeof data === 'object' ? (data as { sponsored?: unknown }).sponsored : undefined
  return Array.isArray(sponsored) && sponsored.length > 0
}

function remember(key: string, data: unknown): void {
  resolved.delete(key)
  resolved.set(key, { data, storedAt: Date.now() })
  while (resolved.size > ASYNC_MAX_ENTRIES) {
    const oldest = resolved.keys().next().value
    if (oldest === undefined) break
    resolved.delete(oldest)
  }
}

/** Entrada guardada (fresca o caducada); al leerla pasa a ser la más reciente para el límite. */
function cached(key: string): { data: unknown; fresh: boolean } | undefined {
  const entry = resolved.get(key)
  if (!entry) return undefined
  resolved.delete(key)
  resolved.set(key, entry)
  return { data: entry.data, fresh: Date.now() - entry.storedAt < ASYNC_TTL_MS }
}

/** Invalidaciones por clave: una respuesta que llega después de invalidar su clave no se guarda. */
const generation = new Map<string, number>()

function load<T>(key: string, fetcher: AsyncFetcher<T>): Inflight {
  const pending = inflight.get(key)
  if (pending) return pending
  const startedAt = generation.get(key) ?? 0
  const controller = new AbortController()
  const promise = fetcher(controller.signal)
    .then((data) => {
      if ((generation.get(key) ?? 0) === startedAt && !isVolatile(key, data)) remember(key, data)
      return data
    })
    .finally(() => {
      if (inflight.get(key)?.promise === promise) inflight.delete(key)
    })
  const entry: Inflight = { promise, controller, waiting: 0 }
  inflight.set(key, entry)
  return entry
}

/**
 * Una pantalla deja de esperar la carga. Si era la última, se cancela en la siguiente vuelta del bucle de eventos:
 * así un remontaje inmediato (StrictMode, volver a la misma clave) la reutiliza en vez de cancelarla.
 */
function release(key: string, entry: Inflight): void {
  entry.waiting -= 1
  setTimeout(() => {
    if (entry.waiting > 0 || inflight.get(key) !== entry) return
    inflight.delete(key)
    entry.controller.abort()
  }, 0)
}

/**
 * Adelanta la carga de una clave (p. ej. al pasar el cursor por un ítem del menú) sin montar nada: la pantalla que
 * la use después la encuentra resuelta o en curso. Los errores se ignoran aquí; la pantalla los muestra al reintentar.
 */
export function preloadAsync<T>(key: string, fetcher: AsyncFetcher<T>): void {
  if (resolved.get(key) && Date.now() - resolved.get(key)!.storedAt < ASYNC_TTL_MS) return
  load(key, fetcher).promise.catch(() => undefined)
}

/** Contador de invalidaciones: los hooks montados vuelven a pedir sus datos cuando cambia. */
let invalidations = 0
const invalidationListeners = new Set<() => void>()

function subscribeInvalidations(listener: () => void): () => void {
  invalidationListeners.add(listener)
  return () => invalidationListeners.delete(listener)
}

/**
 * Descarta los resultados en caché cuyas claves empiezan por `prefix` (tras una mutación o al
 * cambiar de sesión). Las pantallas montadas con esas claves recargan solas; mientras llega la
 * respuesta conservan los últimos datos que ya tenían.
 */
export function invalidateAsync(prefix: string): void {
  // La recarga debe ir al servidor, no a un GET compartido reciente. Con `''` (cambio de sesión) no hace falta: los
  // GET compartidos van por token, y así se conserva lo adelantado en paralelo al perfil al recuperar la sesión.
  if (prefix) forgetSharedGets()
  for (const key of [...resolved.keys()]) {
    if (key.startsWith(prefix)) resolved.delete(key)
  }
  // Peticiones en curso (p. ej. de la sesión anterior): se cancelan, no se reutilizan ni se guardan si ya llegaban.
  for (const [key, entry] of [...inflight]) {
    if (key.startsWith(prefix)) {
      inflight.delete(key)
      generation.set(key, (generation.get(key) ?? 0) + 1)
      entry.controller.abort()
    }
  }
  invalidations += 1
  for (const listener of invalidationListeners) listener()
}

type Settled<T> =
  | { key: string; status: 'loading'; data?: undefined; error?: undefined }
  | { key: string; status: 'success'; data: T; error?: undefined }
  | { key: string; status: 'error'; data?: undefined; error: unknown }

export interface AsyncResult<T> {
  status: 'loading' | 'success' | 'error'
  /** Datos de la clave actual, o los de la última clave resuelta mientras carga la nueva. */
  data: T | undefined
  error: unknown
  /** `true` si `data` no corresponde todavía a la clave actual (p. ej. al cambiar de página). */
  isStale: boolean
  retry: () => void
}

/**
 * Carga datos por clave con caché en memoria (caducidad {@link ASYNC_TTL_MS}, máximo {@link ASYNC_MAX_ENTRIES}
 * claves), deduplicación, cancelación y reintento. La petición se cancela cuando ninguna pantalla la espera ya
 * (desmontaje o cambio de clave) o al invalidar su clave; para que la cancelación llegue a la red, el `fetcher` pasa
 * la señal a la API. Conserva los últimos datos mientras llega la nueva respuesta para evitar parpadeos, y sirve un
 * resultado caducado mientras lo recarga en segundo plano.
 */
export function useAsync<T>(key: string, fetcher: AsyncFetcher<T>): AsyncResult<T> {
  const [settled, setSettled] = useState<Settled<T>>({ key, status: 'loading' })
  const [lastData, setLastData] = useState<T | undefined>(undefined)
  const [attempt, setAttempt] = useState(0)
  const runFetcher = useEffectEvent(() => load(key, fetcher))
  const invalidation = useSyncExternalStore(
    subscribeInvalidations,
    () => invalidations,
    () => 0,
  )

  useEffect(() => {
    if (cached(key)?.fresh) return
    let active = true
    const entry = runFetcher()
    entry.waiting += 1
    ;(entry.promise as Promise<T>).then(
      (data) => {
        if (!active) return
        setSettled({ key, status: 'success', data })
        setLastData(data)
      },
      (error: unknown) => {
        // Una carga cancelada (otra pantalla la soltó o se invalidó) no es un error para quien sigue montado: la
        // invalidación ya provoca una recarga.
        if (active && !entry.controller.signal.aborted) setSettled({ key, status: 'error', error })
      },
    )
    return () => {
      active = false
      release(key, entry)
    }
  }, [key, attempt, invalidation])

  const retry = useCallback(() => {
    resolved.delete(key)
    setSettled({ key, status: 'loading' })
    setAttempt((value) => value + 1)
  }, [key])

  // Caché (fresca, o caducada mientras se recarga): se usa directamente, sin esperar al efecto.
  const hit = resolved.get(key)
  if (hit && !(settled.key === key && settled.status === 'error')) {
    return { status: 'success', data: hit.data as T, error: undefined, isStale: false, retry }
  }
  if (settled.key === key && settled.status !== 'loading') {
    return settled.status === 'success'
      ? { status: 'success', data: settled.data, error: undefined, isStale: false, retry }
      : { status: 'error', data: undefined, error: settled.error, isStale: false, retry }
  }
  return { status: 'loading', data: lastData, error: undefined, isStale: true, retry }
}
