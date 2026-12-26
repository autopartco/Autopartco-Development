import { ApiError, apiRequest } from '@/lib/api'
import type { components } from '@/lib/api-schema'
import { withLegacyGet } from '@/lib/legacy-token-route'
import { rolesFromAccessToken } from '../../lib/jwt'
import { clearSessionHint, setSessionHint } from '../../session-hint'
import { getSession, setSession } from '../../session-store'
import { TwoFactorRequiredError, type AuthService, type RegistrationResult, type Session, type VerifyEmailResult } from '../types'

/**
 * Cuentas contra el backend real (`core/identity/web/AuthController`, `ApiPaths.BASE + "/auth"`,
 * y `MeController`, `ApiPaths.ME`). Rutas públicas según `WebSecurityConfig.PUBLIC_ROUTES`;
 * `/auth/logout` y `/me/**` exigen el access token.
 *
 * Tokens: el refresh token va SOLO en la cookie HttpOnly `autopartco_refresh`
 * (`SameSite=Lax`, `Path=/api/v1/auth`), así que JavaScript nunca lo lee. El access token
 * vive en memoria de este módulo. Al cargar la página, `restore()` pide `/auth/refresh` con
 * la cookie: si sigue válida, la sesión se recupera sin volver a ingresar, también en pestañas nuevas.
 * El logout la borra en el servidor.
 */
const PATHS = {
  login: '/auth/login',
  loginTwoFactor: '/auth/login/two-factor',
  resendTwoFactor: '/auth/login/two-factor/resend',
  social: (provider: string) => `/auth/social/${encodeURIComponent(provider)}`,
  refresh: '/auth/refresh',
  logout: '/auth/logout',
  register: '/auth/register',
  resendVerification: '/auth/verify-email/resend',
  verifyEmail: '/auth/verify-email',
  unlock: '/auth/unlock',
  recoveryRequest: '/auth/password-recovery/request',
  recoveryReset: '/auth/password-recovery/reset',
  profile: '/me/profile',
} as const

/** `LoginResponse` (core/identity). `refreshToken` no viene: está en la cookie. `expiresIn` en segundos. */
/** Con 2FA activa no hay tokens (`accessToken` null): llega el desafío y la sesión se abre con `/auth/login/two-factor`. */
type LoginResponseDto = components['schemas']['LoginResponse']

/** `ProfileResponse` (core/identity/web): la UI solo usa estos campos. */
type ProfileResponseDto = Pick<components['schemas']['ProfileResponse'], 'email' | 'name' | 'surname'>

interface Tokens {
  access: string
  /** Momento (ms) a partir del cual conviene renovar el access token. */
  renewAt: number
}

let tokenProvider: (() => Promise<string | undefined>) | undefined
const restoredListeners = new Set<() => void>()

/**
 * Avisa una vez cuando `restore()` ya tiene access token y aún pide el perfil: quien sepa qué va a necesitar la
 * pantalla (p. ej. el portal) puede pedirlo en paralelo al perfil en vez de esperar a la sesión completa.
 */
export function onAccessTokenRestored(listener: () => void): () => void {
  restoredListeners.add(listener)
  return () => restoredListeners.delete(listener)
}

/** Access token vigente para otros servicios http (portal). Sin sesión devuelve `undefined`. */
export function getAccessToken(): Promise<string | undefined> {
  return tokenProvider ? tokenProvider() : Promise.resolve(undefined)
}

function toUser(profile: ProfileResponseDto): Session['user'] {
  return { name: [profile.name, profile.surname].filter(Boolean).join(' '), email: profile.email }
}

export function createHttpAuthService(): AuthService {
  let tokens: Tokens | undefined

  /** Respuesta de ingreso: con 2FA lanza el desafío; si no, guarda los tokens. */
  function keepOrChallenge(dto: LoginResponseDto) {
    if (dto.twoFactorRequired && dto.challengeId) {
      throw new TwoFactorRequiredError({ challengeId: dto.challengeId, expiresAt: dto.expiresAt ?? null })
    }
    keep(dto)
  }

  function keep(dto: LoginResponseDto) {
    // Renueva 30 s antes de que venza para no fallar en mitad de una petición.
    if (!dto.accessToken) throw new Error('El servidor no entregó la sesión. Intenta ingresar de nuevo.')
    tokens = { access: dto.accessToken, renewAt: Date.now() + Math.max(0, dto.expiresIn - 30) * 1000 }
    // Login, registro con sesión, 2FA, restore y cada refresh pasan por aquí.
    setSessionHint()
  }

  /** Solo un 401 prueba que no hay sesión; un error de red no, y la pista se conserva. */
  function dropHintOnUnauthorized(error: unknown) {
    if (error instanceof ApiError && error.status === 401) clearSessionHint()
  }

  /** Roles del access token vigente (solo para la UI: ver `lib/jwt.ts`). */
  function currentRoles(): string[] {
    return tokens ? rolesFromAccessToken(tokens.access) : []
  }

  /** Tras renovar el token, refleja en la sesión visible un cambio de roles (p. ej. la cuenta pasó a almacén). */
  function syncRoles() {
    const session = getSession()
    if (!session || session.simulated) return
    const roles = currentRoles()
    if (roles.join() !== session.roles.join()) setSession({ ...session, roles })
  }

  /** Pide un access token nuevo usando la cookie de refresh (el navegador la envía sola). */
  function refreshSession(): Promise<LoginResponseDto> {
    return apiRequest<LoginResponseDto>(PATHS.refresh, { method: 'POST', credentials: 'include' })
  }

  /** Access token vigente; si está por vencer, lo renueva con la cookie. */
  let renewing: Promise<string | undefined> | undefined

  async function accessToken(): Promise<string | undefined> {
    if (!tokens) return undefined
    if (Date.now() < tokens.renewAt) return tokens.access
    // Varias peticiones a la vez con el token por vencer comparten una sola renovación.
    renewing ??= (async () => {
      try {
        keep(await refreshSession())
        syncRoles()
        return tokens?.access
      } catch (error) {
        tokens = undefined
        dropHintOnUnauthorized(error)
        return undefined
      } finally {
        renewing = undefined
      }
    })()
    return renewing
  }

  tokenProvider = accessToken

  return {
    simulated: false,

    async restore() {
      // Sin sesión previa, el refresh falla (401) y la app muestra la pantalla de ingreso.
      try {
        keep(await refreshSession())
      } catch (error) {
        tokens = undefined
        dropHintOnUnauthorized(error)
        return undefined
      }
      for (const listener of [...restoredListeners]) listener()
      try {
        const profile = await apiRequest<ProfileResponseDto>(PATHS.profile, { token: tokens?.access })
        return { user: toUser(profile), roles: currentRoles(), simulated: false }
      } catch {
        tokens = undefined
        return undefined
      }
    },

    getAccessToken: accessToken,

    async login({ email, password }) {
      keepOrChallenge(await apiRequest<LoginResponseDto>(PATHS.login, {
        body: { email: email.trim(), password },
        credentials: 'include',
      }))
      try {
        const profile = await apiRequest<ProfileResponseDto>(PATHS.profile, { token: tokens?.access })
        return { user: toUser(profile), roles: currentRoles(), simulated: false }
      } catch {
        // El perfil es informativo: si falla, la sesión sigue siendo válida.
        return { user: { name: email.trim(), email: email.trim() }, roles: currentRoles(), simulated: false }
      }
    },

    async socialLogin(provider, token, registration) {
      keepOrChallenge(await apiRequest<LoginResponseDto>(PATHS.social(provider), {
        body: { token, registration },
        credentials: 'include',
      }))
      try {
        const profile = await apiRequest<ProfileResponseDto>(PATHS.profile, { token: tokens?.access })
        return { user: toUser(profile), roles: currentRoles(), simulated: false }
      } catch {
        return { user: { name: 'Cliente', email: '' }, roles: currentRoles(), simulated: false }
      }
    },

    async verifyTwoFactor(challengeId, code) {
      keep(await apiRequest<LoginResponseDto>(PATHS.loginTwoFactor, {
        body: { challengeId, code: code.trim() },
        credentials: 'include',
      }))
      try {
        const profile = await apiRequest<ProfileResponseDto>(PATHS.profile, { token: tokens?.access })
        return { user: toUser(profile), roles: currentRoles(), simulated: false }
      } catch {
        return { user: { name: 'Cliente', email: '' }, roles: currentRoles(), simulated: false }
      }
    },

    async resendTwoFactor(challengeId) {
      return apiRequest<components['schemas']['TwoFactorResendResponse']>(PATHS.resendTwoFactor, { body: { challengeId } })
    },

    async logout() {
      // Renueva el access token con la cookie si hace falta: el logout exige access token.
      const token = await accessToken()
      tokens = undefined
      clearSessionHint()
      if (!token) return
      // Revoca la sesión y el servidor borra la cookie; si falla, la sesión local ya se cerró igual.
      await apiRequest<void>(PATHS.logout, { method: 'POST', token, credentials: 'include' }).catch(() => undefined)
    },

    async register(input) {
      return apiRequest<RegistrationResult>(PATHS.register, {
        body: { ...input, email: input.email.trim() },
      })
    },

    async verifyEmail(token) {
      return withLegacyGet(
        () => apiRequest<VerifyEmailResult>(PATHS.verifyEmail, { method: 'POST', body: { token } }),
        () => apiRequest<VerifyEmailResult>(`${PATHS.verifyEmail}?token=${encodeURIComponent(token)}`),
      )
    },

    async unlockAccount(token) {
      // `UnlockAccountResponse`: message.
      const dto = await withLegacyGet(
        () => apiRequest<{ message: string }>(PATHS.unlock, { method: 'POST', body: { token } }),
        () => apiRequest<{ message: string }>(`${PATHS.unlock}?token=${encodeURIComponent(token)}`),
      )
      return dto.message
    },

    async resendVerification(email) {
      return apiRequest<components['schemas']['ResendVerificationResponse']>(PATHS.resendVerification, { body: { email: email.trim() } })
    },

    async requestPasswordRecovery(email) {
      const dto = await apiRequest<{ message: string }>(PATHS.recoveryRequest, { body: { email: email.trim() } })
      return dto.message
    },

    async resetPassword(token, password) {
      const dto = await apiRequest<{ message: string }>(PATHS.recoveryReset, { body: { token: token.trim(), password } })
      return dto.message
    },
  }
}
