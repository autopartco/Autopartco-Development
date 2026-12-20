import { ApiError } from './api'

/**
 * S11: los enlaces de correo envían el token por `POST`. Un backend anterior (frontend publicado antes que el backend,
 * o rollback del backend) aún no tiene esas rutas públicas y responde 401, 404 o 405: entonces se repite con el `GET
 * ?token=` antiguo. Retirar junto con los GET heredados del backend (2027-01).
 */
export async function withLegacyGet<T>(post: () => Promise<T>, legacyGet: () => Promise<T>): Promise<T> {
  try {
    return await post()
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 404 || error.status === 405)) {
      return legacyGet()
    }
    throw error
  }
}
