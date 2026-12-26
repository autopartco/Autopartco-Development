import { cachedGet, type HttpResult } from '@/lib/http'
import { getAuthService } from '@/features/auth/api/auth-service'
import { getAccessToken } from '@/features/auth/api/http/http-auth-service'
import { hasSessionHint } from '@/features/auth/session-hint'
import type { ProductOptionsResponseDto, StoreResponseDto } from '../dto'
import { MarketplaceError, type StoreSummary } from '../types'
import { PATHS } from './paths'
import { toCategory, type Lookups } from './product-mappers'

export type Getter = <T>(
  path: string,
  extraHeaders?: Record<string, string>,
  onHeaders?: (headers: Headers) => void,
  signal?: AbortSignal,
) => Promise<T>

/** Piezas compartidas por los módulos del servicio HTTP: transporte, sesión y catálogos auxiliares. */
export interface HttpContext {
  get: Getter
  bearer: () => Promise<string | undefined>
  assetUrl: (path: string) => string
  toStore: (dto: StoreResponseDto) => StoreSummary
  lookups: () => Promise<Lookups>
}

export function createHttpContext(baseUrl: string): HttpContext {
  const root = baseUrl.replace(/\/+$/, '')

  /** Access token de la sesión, si la hay. Nunca lanza: sin sesión (o si no se pudo renovar) la petición va anónima. */
  async function bearer(): Promise<string | undefined> {
    if (!hasSessionHint()) {
      // Sin pista de sesión no se espera al servicio de cuentas (ADR 0014 §2.4); su carga y la recuperación siguen en segundo plano.
      void getAuthService().catch(() => {})
      return undefined
    }
    try {
      await getAuthService()
      return await getAccessToken()
    } catch {
      return undefined
    }
  }

  /**
   * GET con caché por ETag (`lib/http`): solo sin `Authorization`; home y anuncios nunca se guardan.
   * `credentials: 'include'` deja viajar la cookie `ap_area` (CORS ya permite credenciales con orígenes explícitos).
   */
  async function send(
    path: string,
    extraHeaders: Record<string, string>,
    token: string | undefined,
    signal?: AbortSignal,
  ): Promise<HttpResult<unknown> | Response> {
    try {
      return await cachedGet<unknown>(`${root}${path}`, {
        signal,
        credentials: 'include',
        headers: { Accept: 'application/json', ...extraHeaders, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      })
    } catch (cause) {
      if (signal?.aborted) throw cause
      throw new MarketplaceError('No hay conexión con el servidor de Autopartco.', { cause })
    }
  }

  async function get<T>(
    path: string,
    extraHeaders: Record<string, string> = {},
    onHeaders?: (headers: Headers) => void,
    signal?: AbortSignal,
  ): Promise<T> {
    // Las rutas de productos son públicas, pero el precio depende de quién compra (precio para clientes frecuentes):
    // con sesión llevan el token.
    const token = ['/marketplace/products', '/marketplace/search', '/marketplace/home', '/marketplace/ads'].some((prefix) =>
      path.startsWith(prefix),
    )
      ? await bearer()
      : undefined
    let response = await send(path, extraHeaders, token, signal)
    // Un token vencido o revocado no debe impedir ver el catálogo: se reintenta como visitante.
    if (response instanceof Response && response.status === 401 && token) response = await send(path, extraHeaders, undefined, signal)
    if (!(response instanceof Response)) {
      onHeaders?.(response.headers)
      return response.data as T
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        message?: string
        code?: string
        error?: { message?: string; code?: string }
      } | null
      throw new MarketplaceError(body?.error?.message ?? body?.message ?? `El servidor respondió ${response.status}.`, {
        status: response.status,
        code: body?.error?.code ?? body?.code,
      })
    }
    onHeaders?.(response.headers)
    return (await response.json()) as T
  }

  /** Las rutas de marca llegan como `/api/v1/...`; con una API en otro dominio se resuelven contra su origen. */
  function assetUrl(path: string): string {
    return /^https?:\/\//.test(root) ? new URL(path, root).toString() : path
  }

  function toStore(dto: StoreResponseDto): StoreSummary {
    // TODO(api): StoreResponse no informa ciudad ni cuántos productos publica. Tampoco el distintivo
    // "Recomendado" (`recommended`): sin él no se muestra el badge ni el filtro de tiendas recomendadas.
    return { id: dto.id, name: dto.businessName, logoUrl: `${root}${PATHS.storeAsset(dto.id, 'logo')}` }
  }

  let lookupsPromise: Promise<Lookups> | undefined
  function lookups(): Promise<Lookups> {
    lookupsPromise ??= Promise.all([
      get<ProductOptionsResponseDto>(PATHS.options),
      get<StoreResponseDto[]>(PATHS.stores),
    ]).then(([options, stores]) => ({
      categories: new Map(options.categories.map((item) => [item.id, toCategory(item)])),
      stores: new Map(stores.map((item) => [item.id, toStore(item)])),
    }))
    lookupsPromise.catch(() => {
      lookupsPromise = undefined
    })
    return lookupsPromise
  }

  return { get, bearer, assetUrl, toStore, lookups }
}
