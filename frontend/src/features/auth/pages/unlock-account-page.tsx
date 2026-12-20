import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2Icon } from 'lucide-react'
import { FormAlert } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { useLinkToken } from '@/lib/use-link-token'
import { getAuthService } from '../api/auth-service'
import { AuthShell } from '../components/auth-shell'

/** El token es de un solo uso: una promesa por token para no consumirlo dos veces (StrictMode). */
const unlocks = new Map<string, Promise<string>>()

function unlock(token: string): Promise<string> {
  let pending = unlocks.get(token)
  if (!pending) {
    pending = getAuthService().then((service) => service.unlockAccount(token))
    unlocks.set(token, pending)
  }
  return pending
}

type State = { status: 'loading' } | { status: 'success'; message: string } | { status: 'error'; message: string }

/**
 * `/desbloquear-cuenta#token=`: enlace del correo de desbloqueo tras varios intentos fallidos (`AccountUnlockService`).
 * Llama a `POST /auth/unlock` con el token en el cuerpo.
 */
export default function UnlockAccountPage() {
  const token = useLinkToken()
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    if (!token) return
    let active = true
    unlock(token).then(
      (message) => active && setState({ status: 'success', message }),
      (error: unknown) =>
        active &&
        setState({
          status: 'error',
          message: error instanceof ApiError ? error.message : 'No pudimos desbloquear tu cuenta. Inténtalo de nuevo.',
        }),
    )
    return () => {
      active = false
    }
  }, [token])

  const current: State = token ? state : { status: 'error', message: 'El enlace no trae el código de desbloqueo.' }

  return (
    <AuthShell crumbs={[{ label: 'Inicio', to: '/' }, { label: 'Desbloquear cuenta' }]} label="Cuenta Autopartco" title="Desbloquear cuenta">
      <title>Desbloquear cuenta | Autopartco</title>
      {current.status === 'loading' ? (
        <p role="status" className="text-ap-muted">
          Desbloqueando tu cuenta…
        </p>
      ) : current.status === 'success' ? (
        <div role="status" className="flex flex-col items-start gap-4">
          <p className="flex items-start gap-2 text-lg font-semibold">
            <CheckCircle2Icon className="mt-1 size-5 shrink-0 text-ap-success" aria-hidden />
            {current.message}
          </p>
          <Button nativeButton={false} render={<Link to="/ingresar" />}>
            Ingresar
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-4">
          <FormAlert title={current.message}>
            <p>Si el enlace venció, intenta ingresar de nuevo y pide otro desde la pantalla de ingreso, o recupera tu contraseña.</p>
          </FormAlert>
          <Button variant="outline" nativeButton={false} render={<Link to="/recuperar-contrasena" />}>
            Recuperar contraseña
          </Button>
        </div>
      )}
    </AuthShell>
  )
}
