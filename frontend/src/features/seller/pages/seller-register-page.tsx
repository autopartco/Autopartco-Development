import { useSessionState } from '@/features/auth/hooks'
import { accountKindOf } from '@/features/auth/lib/account-menu-items'
import { CustomerApplication } from './register/customer-application'
import { Loading } from './register/layout'
import { NotEligible } from './register/not-eligible'
import { PublicApplication } from './register/public-application'

/**
 * `/vender/registro`. Según la sesión (los roles solo deciden qué se muestra; el servidor autoriza):
 * - Sin sesión: `POST /store-applications` (multipart, público) crea la cuenta y la solicitud.
 * - Cliente: `POST /me/store-applications` con su cuenta; si ya tiene una solicitud en curso
 *   (`GET /me/store-applications`), muestra su estado en vez del formulario.
 * - Gerente de almacén u otra cuenta: no hay formulario.
 * TODO(flujo): la elección o pago del plan queda fuera. La configuración del almacén (logo y
 * banner) se hace en `/seller/setup` con la sesión de la cuenta solicitante.
 */
export default function SellerRegisterPage() {
  const { session, ready } = useSessionState()
  if (!ready) return <Loading message="Cargando tu sesión…" />
  if (!session) return <PublicApplication />
  const kind = accountKindOf(session.roles)
  if (kind === 'customer') return <CustomerApplication key={session.user.email} email={session.user.email} />
  return <NotEligible kind={kind === 'store' ? 'store' : 'other'} />
}
