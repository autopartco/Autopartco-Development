/**
 * Cliente HTTP mínimo para la API de Autopartco (cuentas y solicitudes de almacén).
 * La fuente de datos es la misma variable que usa el marketplace: con `mock`, las
 * pantallas usan servicios simulados y no llaman al servidor.
 */
export const DATA_SOURCE: 'mock' | 'http' = import.meta.env.VITE_MARKETPLACE_DATA_SOURCE === 'http' ? 'http' : 'mock'

/** Incluye el prefijo `ApiPaths.BASE` (`/api/v1`). Solo es una URL pública: no hay secretos en el cliente. */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/+$/, '')

/**
 * Convierte una ruta de la API que viene en una respuesta (p. ej. `/api/v1/marketplace/stores/{id}/brand/logo?v=…`)
 * en una URL que el navegador pueda cargar: con la API en otro dominio, la ruta relativa apuntaría al frontend.
 */
export function apiAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null
  if (/^(https?:|data:|blob:)/.test(path)) return path
  return /^https?:\/\//.test(API_BASE_URL) ? new URL(path, API_BASE_URL).toString() : path
}

/**
 * Error de la API. El backend responde `{ error: { code, message, details } }`
 * (`shared/error/GlobalExceptionHandler`); en `VALIDATION_ERROR`, `details` es un
 * mapa campo -> mensaje (p. ej. `email` o, en multipart, `account.email`).
 */
export class ApiError extends Error {
  readonly status?: number
  readonly code?: string
  readonly fieldErrors: Readonly<Record<string, string>>
  /** `error.details` tal como llega (p. ej. `{ items: [...] }` en el checkout, mapa de campos o `null`); `fieldErrors` solo conserva las cadenas. */
  readonly details: unknown

  constructor(
    message: string,
    options: { status?: number; code?: string; fieldErrors?: Record<string, string>; details?: unknown; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause })
    this.name = 'ApiError'
    this.status = options.status
    this.code = options.code
    this.fieldErrors = options.fieldErrors ?? {}
    this.details = options.details ?? null
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: unknown }
}

function readFieldErrors(details: unknown): Record<string, string> {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return {}
  return Object.fromEntries(
    Object.entries(details as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Objeto (se envía como JSON) o `FormData` (multipart; el navegador pone el boundary). */
  body?: unknown
  /** Access token para rutas autenticadas. */
  token?: string
  signal?: AbortSignal
  /** `include` envía la cookie de sesión al backend en otro puerto (login, refresh y logout). */
  credentials?: RequestCredentials
}

/**
 * GET compartidos (§22.5): dos GET idénticos (misma ruta y mismo token) en curso hacen una sola petición, y una
 * respuesta llegada hace menos de `RECENT_MS` se reutiliza. Así la carga de una pantalla no repite `/me/stores` ni el
 * perfil aunque los pidan varios componentes, y lo adelantado en paralelo (`prefetch`) sirve al montarlos. Cualquier
 * escritura vacía lo compartido, para que la recarga posterior vaya al servidor. No aplica con `signal` ni
 * `credentials` (login, refresh): esas peticiones son siempre propias.
 */
// Corto a propósito: cubre la carga de una pantalla, pero no la consulta repetida de quien sondea un estado (los
// resultados de pago consultan cada 3 s y cada consulta debe llegar al servidor).
const RECENT_MS = 2_000
const sharedGets = new Map<string, { promise: Promise<unknown>; settledAt?: number }>()

/** Olvida los GET compartidos (tras una escritura o al invalidar datos en memoria). */
export function forgetSharedGets(): void {
  sharedGets.clear()
}

function sharedGet<T>(key: string, run: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const known = sharedGets.get(key)
  if (known && (known.settledAt === undefined || now - known.settledAt < RECENT_MS)) return known.promise as Promise<T>
  for (const [candidate, entry] of sharedGets) {
    if (entry.settledAt !== undefined && now - entry.settledAt >= RECENT_MS) sharedGets.delete(candidate)
  }
  const entry: { promise: Promise<T>; settledAt?: number } = { promise: run() }
  sharedGets.set(key, entry)
  entry.promise.then(
    () => {
      entry.settledAt = Date.now()
    },
    () => {
      // Los errores no se reutilizan: el siguiente intento vuelve al servidor.
      if (sharedGets.get(key) === entry) sharedGets.delete(key)
    },
  )
  return entry.promise
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET')
  if (method !== 'GET') {
    forgetSharedGets()
    try {
      return await sendRequest<T>(path, options)
    } finally {
      forgetSharedGets()
    }
  }
  if (options.signal || options.credentials) return sendRequest<T>(path, options)
  return sharedGet(`${options.token ?? ''} ${path}`, () => sendRequest<T>(path, options))
}

async function sendRequest<T>(path: string, options: RequestOptions): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: BodyInit | undefined
  if (options.body instanceof FormData) {
    body = options.body
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
      signal: options.signal,
      credentials: options.credentials,
    })
  } catch (cause) {
    throw new ApiError('No hay conexión con el servidor de Autopartco. Revisa tu internet e inténtalo de nuevo.', { cause })
  }

  if (!response.ok) throw await responseError(response)
  if (response.status === 204) return undefined as T
  // 202 sin cuerpo (p. ej. la lista de espera): no hay JSON que leer.
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

async function responseError(response: Response): Promise<ApiError> {
  const payload = (await response.json().catch(() => null)) as ErrorBody | null
  return new ApiError(payload?.error?.message ?? `El servidor respondió ${response.status}. Inténtalo de nuevo en unos minutos.`, {
    status: response.status,
    code: payload?.error?.code,
    fieldErrors: readFieldErrors(payload?.error?.details),
    details: payload?.error?.details,
  })
}

/** Descarga un archivo (p. ej. CSV) con la misma gestión de errores que `apiRequest`. */
export async function apiBlob(path: string, options: Pick<RequestOptions, 'token' | 'signal'> = {}): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      headers: options.token ? { Authorization: `Bearer ${options.token}` } : undefined,
      signal: options.signal,
    })
  } catch (cause) {
    throw new ApiError('No hay conexión con el servidor de Autopartco. Revisa tu internet e inténtalo de nuevo.', { cause })
  }
  if (!response.ok) throw await responseError(response)
  return await response.blob()
}

/** Lee un campo numérico de `error.details` (p. ej. `limit`, `used`). */
export function detailNumber(error: ApiError, key: string): number | undefined {
  const details = error.details
  if (!details || typeof details !== 'object') return undefined
  const value = (details as Record<string, unknown>)[key]
  return typeof value === 'number' ? value : undefined
}

/** Lee un campo de texto de `error.details` (p. ej. `capability`, `planCode`). */
export function detailText(error: ApiError, key: string): string | undefined {
  const details = error.details
  if (!details || typeof details !== 'object') return undefined
  const value = (details as Record<string, unknown>)[key]
  return typeof value === 'string' ? value : undefined
}

/** Espera simulada para los servicios `mock` (deja ver los estados de carga). */
export function simulateLatency(ms = 650): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}
