import { useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { FormAlert, PasswordField, TextField } from '@/components/common/form-fields'
import { focusFirstError } from '../lib/account'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { getPortalService } from '@/features/portal/api/portal-service'
import { getSellerApplicationService } from '@/features/seller/api/seller-service'
import { SELLER_SETUP_PATH } from '@/features/seller/hooks'
import { getAuthService } from '../api/auth-service'
import { accountKindOf } from '../lib/account-menu-items'
import { loginDestination } from '../lib/login-destination'
import { AuthShell, SimulatedNotice } from '../components/auth-shell'
import { ResendVerification } from '../components/resend-verification'
import { SocialLogin } from '../components/social-login'
import { TwoFactorStep } from '../components/two-factor-step'
import { TwoFactorRequiredError, type Session, type TwoFactorChallenge } from '../api/types'
import { useSession } from '../hooks'
import { compact, emailError, type FieldErrors } from '../lib/validation'
import { safeReturnPath } from '../lib/return-path'
import { setSession } from '../session-store'

/**
 * Panel de inicio según el rol y los permisos ({@link loginDestination}). Para un cliente consulta si ya tiene un
 * almacén activo (propio o como colaborador) o un alta pendiente de configurar; si la consulta falla, se queda en el
 * marketplace.
 */
async function destinationAfterLogin(roles: readonly string[], returnTo: string): Promise<string> {
  const facts = { roles, hasActiveStore: false, setupPending: false }
  if ((returnTo === '/' || returnTo.startsWith('/portal')) && accountKindOf(roles) === 'customer') {
    const [stores, applications] = await Promise.allSettled([
      getPortalService().then((service) => service.myStores()),
      getSellerApplicationService().then((service) => service.myApplications()),
    ])
    if (stores.status === 'fulfilled') facts.hasActiveStore = stores.value.some((store) => store.applicationStatus === 'ACTIVE')
    if (applications.status === 'fulfilled') {
      facts.hasActiveStore ||= applications.value.some((application) => application.status === 'ACTIVE')
      facts.setupPending = applications.value.some((application) => application.status === 'CONFIGURATION_PENDING')
    }
  }
  return loginDestination(facts, returnTo, SELLER_SETUP_PATH)
}

const FIELDS = ['email', 'password'] as const
const fieldId = (field: string) => `ingreso-${field}`

export default function LoginPage() {
  const session = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  // Destino de vuelta: `?next=` (guardas de ruta) o `state.from`; solo rutas internas.
  const returnTo = safeReturnPath(searchParams.get('next') ?? (location.state as { from?: unknown } | null)?.from)
  const hasNext = searchParams.has('next') && returnTo !== '/'
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<{ title: string; credentials?: boolean; unverifiedEmail?: string }>()
  const login = useSubmitOnce(async (credentials: { email: string; password: string }) => (await getAuthService()).login(credentials))
  const submitting = login.pending
  const alertRef = useRef<HTMLDivElement>(null)
  const [challenge, setChallenge] = useState<TwoFactorChallenge>()

  async function enter(opened: Session) {
    setSession(opened)
    navigate(await destinationAfterLogin(opened.roles, returnTo), { replace: true })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '')
    const password = String(data.get('password') ?? '')
    const next = compact({
      email: emailError(email),
      password: password ? undefined : 'La contraseña es obligatoria.',
    })
    setErrors(next)
    setFormError(undefined)
    if (Object.keys(next).length > 0) {
      focusFirstError(FIELDS, next, fieldId)
      return
    }
    // ÚNICA escritura: el ingreso ocurre al pulsar «Ingresar»; el candado evita el doble envío.
    const result = await login.run({ email, password })
    if (result.status === 'ok') {
      await enter(result.value)
    } else if (result.status === 'error') {
      const error = result.error
      if (error instanceof TwoFactorRequiredError) {
        setFormError(undefined)
        setChallenge(error.challenge)
        return
      }
      // El backend responde lo mismo si la contraseña no coincide, si la cuenta no está
      // verificada o si está bloqueada (no revela cuál): el mensaje cubre los tres casos.
      if (error instanceof ApiError && error.code === 'UNAUTHORIZED') {
        setFormError({ title: 'No pudimos ingresar con ese correo y esa contraseña.', credentials: true })
      } else if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
        // Solo llega con la contraseña correcta: se puede ofrecer el reenvío al correo escrito.
        setFormError({ title: error.message, unverifiedEmail: email })
      } else {
        setFormError({ title: error instanceof ApiError ? error.message : 'No pudimos ingresar. Inténtalo de nuevo.' })
        if (error instanceof ApiError) setErrors(error.fieldErrors)
      }
      requestAnimationFrame(() => alertRef.current?.focus())
    }
  }

  const crumbs = [{ label: 'Inicio', to: '/' }, { label: 'Ingresar' }]

  // Con sesión activa no hay nada que hacer aquí: seguimos al destino (guarda de ruta o inicio).
  if (session) return <Navigate to={returnTo} replace />


  return (
    <AuthShell
      crumbs={crumbs}
      label="Cuenta Autopartco"
      title="Ingresar"
      description={
        <p>
          {hasNext
            ? 'Ingresa para continuar donde ibas. Usa el correo y la contraseña de tu cuenta.'
            : 'Entra con el correo y la contraseña de tu cuenta de cliente o de almacén.'}
        </p>
      }
    >
      <title>Ingresar | Autopartco</title>
      {challenge ? (
        <TwoFactorStep challenge={challenge} onSession={enter} onCancel={() => setChallenge(undefined)} />
      ) : (
      <>
      <SocialLogin mode="login" onSession={enter} />
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5" aria-busy={submitting || undefined}>
        {formError ? (
          <FormAlert ref={alertRef} title={formError.title}>
            {formError.credentials ? (
              <ul className="mt-1 list-disc pl-5">
                <li>Revisa que el correo y la contraseña estén bien escritos.</li>
                <li>Si acabas de crear la cuenta, primero abre el enlace que te enviamos al correo.</li>
                <li>Tras varios intentos fallidos la cuenta se bloquea un rato por seguridad.</li>
              </ul>
            ) : null}
            {formError.unverifiedEmail ? (
              <div className="mt-2 flex flex-col gap-2">
                <p>Abre el enlace que te enviamos al registrarte. Si venció o no lo encuentras, pide uno nuevo.</p>
                <ResendVerification email={formError.unverifiedEmail} />
              </div>
            ) : null}
          </FormAlert>
        ) : null}
        <TextField
          id={fieldId('email')}
          name="email"
          type="email"
          label="Correo"
          autoComplete="email"
          inputMode="email"
          maxLength={100}
          required
          error={errors.email}
        />
        <div className="flex flex-col gap-1">
          <PasswordField
            id={fieldId('password')}
            name="password"
            label="Contraseña"
            autoComplete="current-password"
            maxLength={72}
            required
            error={errors.password}
          />
          <Link
            to="/recuperar-contrasena"
            className="inline-flex min-h-11 w-fit items-center text-sm font-medium text-ap-red underline-offset-4 hover:text-ap-red-hover hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <Button type="submit" className="w-full sm:w-auto sm:self-start" loading={submitting} loadingText="Ingresando…">
          Ingresar
        </Button>
        <p className="border-t border-ap-line pt-4 text-sm text-ap-muted">
          ¿Aún no tienes cuenta?{' '}
          <Link to="/registro" className="inline-flex min-h-11 items-center font-medium text-ap-red underline-offset-4 hover:text-ap-red-hover hover:underline">
            Crear cuenta
          </Link>
        </p>
        <SimulatedNotice />
      </form>
      </>
      )}
    </AuthShell>
  )
}
