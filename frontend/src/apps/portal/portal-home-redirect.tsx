import { Navigate, useParams } from 'react-router'

/** Ruta desconocida del portal: a Inicio con ruta absoluta (una relativa se anidaría en bucle). */
export function PortalHomeRedirect() {
  const { storeId = '' } = useParams()
  return <Navigate to={`/portal/${encodeURIComponent(storeId)}/inicio`} replace />
}
