import { useNavigate } from 'react-router'
import { replaceSessionAfterSetup } from '../../lib/replace-session'

/** Al terminar, reemplaza la sesión con los tokens nuevos (rol de gerente) y entra al portal. */
export function useFinish() {
  const navigate = useNavigate()
  return async function finish() {
    const session = await replaceSessionAfterSetup()
    navigate(session ? '/portal' : '/ingresar', { replace: true, state: { from: '/portal' } })
  }
}
