import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

/** Token de un enlace de correo: `#token=` (S11) o `?token=` (enlaces enviados antes). */
export function readLinkToken(search: string, hash: string): string {
  return new URLSearchParams(hash.replace(/^#/, '')).get('token') ?? new URLSearchParams(search).get('token') ?? ''
}

const STORAGE_PREFIX = 'link-token:'

function remembered(pathname: string, fromUrl: string): string {
  try {
    if (fromUrl) {
      sessionStorage.setItem(STORAGE_PREFIX + pathname, fromUrl)
      return fromUrl
    }
    return sessionStorage.getItem(STORAGE_PREFIX + pathname) ?? ''
  } catch {
    return fromUrl
  }
}

/**
 * Lee el token del enlace una sola vez y lo quita de la barra y del historial (sin recargar), para que no quede a la
 * vista, en el historial ni en el Referer de la siguiente página. Conserva el resto de la consulta y `history.state`.
 * Se recuerda en `sessionStorage` de la pestaña y la ruta, para que recargar a mitad de un formulario no lo pierda.
 */
export function useLinkToken(): string {
  const location = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => remembered(location.pathname, readLinkToken(location.search, location.hash)))

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const inHash = new URLSearchParams(location.hash.replace(/^#/, '')).has('token')
    if (!params.has('token') && !inHash) return
    params.delete('token')
    const search = params.toString()
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : '', hash: inHash ? '' : location.hash },
      { replace: true, state: location.state },
    )
  }, [location, navigate])

  return token
}
