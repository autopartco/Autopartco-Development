import { adminAccessOf } from '@/features/admin/lib/access'
import { accountKindOf } from './account-menu-items'

/** Lo que se sabe de la cuenta al iniciar sesión para elegir su panel. */
export interface LoginFacts {
  roles: readonly string[]
  /** Cliente con almacén activo (solicitud propia o colaborador invitado). */
  hasActiveStore: boolean
  /** Cliente con solicitud aprobada pendiente de configurar. */
  setupPending: boolean
}

export const PORTAL_HOME = '/portal'
export const ADMIN_HOME = '/admin'

/**
 * Panel de inicio según el rol y los permisos: almacén → portal; equipo de Autopartco (ROOT o STAFF) → consola;
 * cliente con almacén activo → portal; cliente con alta pendiente → configuración; el resto se queda en el marketplace.
 * Si el ingreso viene de una página concreta (`?next=` de una guarda o `state.from`, p. ej. el checkout), se vuelve a
 * ella: el usuario iba ahí. Solo el ingreso «en frío» (destino `/`) elige panel.
 */
export function loginDestination(facts: LoginFacts, returnTo: string, setupPath: string): string {
  const kind = accountKindOf(facts.roles)
  // Un cliente que iba al portal sin almacén activo pero con el alta aprobada va a terminarla.
  if (kind === 'customer' && returnTo.startsWith(PORTAL_HOME) && !facts.hasActiveStore && facts.setupPending) {
    return setupPath
  }
  if (returnTo !== '/') return returnTo
  if (kind === 'store') return PORTAL_HOME
  if (adminAccessOf(facts.roles).allowed) return ADMIN_HOME
  if (kind === 'customer') {
    if (facts.hasActiveStore) return PORTAL_HOME
    if (facts.setupPending) return setupPath
  }
  return returnTo
}
