import { useEffect } from 'react'
import { Navigate } from 'react-router'
import { LoadingState } from '@/components/common/states'
import { useSessionState } from '@/features/auth/hooks'
import { loginPathFor } from '@/features/auth/lib/return-path'
import { getSellerApplicationService } from '../api/seller-service'
import { SELLER_SETUP_PATH, useSellerCta } from '../hooks'
import { Shell } from './setup/shell'
import { SetupWizard } from './setup/setup-wizard'
import { useFinish } from './setup/use-finish'
import { WrongAccount } from './setup/wrong-account'

/**
 * `/seller/setup`: exige sesión. La cuenta solicitante, con su solicitud `CONFIGURATION_PENDING`, completa
 * marca y descripción, se activa y la sesión pasa a gerente del almacén. Un `?token=` de enlaces viejos
 * se ignora y se borra de la URL: la identidad sale siempre de la sesión (ADR 0003).
 */
export default function SellerSetupPage() {
  const { session, ready } = useSessionState()
  const seller = useSellerCta()
  const finish = useFinish()

  // Saca un `?token=` heredado de la barra y del historial. Se conserva history.state para no romper el router.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('token')) {
      window.history.replaceState(window.history.state, '', SELLER_SETUP_PATH)
    }
  }, [])

  if (!ready) {
    return (
      <Shell title="Configura tu almacén">
        <LoadingState label="Cargando…" rows={2} className="mt-6" />
      </Shell>
    )
  }
  if (!session) return <Navigate to={loginPathFor(SELLER_SETUP_PATH)} replace />
  if (seller.state === 'loading') {
    return (
      <Shell title="Configura tu almacén">
        <LoadingState label="Buscando tu solicitud…" rows={2} className="mt-6" />
      </Shell>
    )
  }
  // Almacén ya activo (solicitud ACTIVE o rol de almacén): nada que configurar.
  if (seller.state === 'manage') return <Navigate to="/portal" replace />

  const application = seller.application
  if (seller.state === 'review' && application?.status === 'CONFIGURATION_PENDING') {
    return (
      <Shell title="Configura tu almacén">
        <SetupWizard
          submit={async (details, onSaved) => {
            await (await getSellerApplicationService()).completeSetupAuthenticated(application.applicationId, details)
            onSaved()
            await finish()
          }}
        />
      </Shell>
    )
  }
  return <WrongAccount />
}
