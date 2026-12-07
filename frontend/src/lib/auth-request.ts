import { ApiError, apiBlob, apiRequest, type RequestOptions } from '@/lib/api'
import { getAuthService } from '@/features/auth/api/auth-service'
import { setSession } from '@/features/auth/session-store'

type AuthOptions = Omit<RequestOptions, 'token'>

/** Token de la sesión, o 401 sin llamar al servidor (la ruta exige sesión). */
export async function requireAccessToken(): Promise<string> {
  const token = await (await getAuthService()).getAccessToken()
  if (!token) throw new ApiError('Tu sesión venció. Ingresa de nuevo para continuar.', { status: 401, code: 'UNAUTHORIZED' })
  return token
}

/**
 * Política única ante un 401: la sesión ya no vale (token vencido o revocado), así que se limpia la sesión local
 * y la guarda de ruta (`RequireSession`) lleva al login conservando el destino. Un 403 pasa tal cual para que
 * cada pantalla diga «no tienes acceso» sin tocar la sesión.
 */
async function withSessionPolicy<T>(send: (token: string) => Promise<T>): Promise<T> {
  try {
    return await send(await requireAccessToken())
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) setSession(undefined)
    throw error
  }
}

/** Petición autenticada (comprador, portal y admin). */
export function authRequest<T>(path: string, options: AuthOptions = {}): Promise<T> {
  return withSessionPolicy((token) => apiRequest<T>(path, { ...options, token }))
}

/** Descarga autenticada con la misma política. */
export function authBlob(path: string, options: Pick<RequestOptions, 'signal'> = {}): Promise<Blob> {
  return withSessionPolicy((token) => apiBlob(path, { ...options, token }))
}
