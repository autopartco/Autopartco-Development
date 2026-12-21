import { ApiError, simulateLatency } from '@/lib/api'
import { getSession } from '../../session-store'
import { TwoFactorRequiredError, type AuthService, type Session } from '../types'

/**
 * Cuentas simuladas para desarrollar la UI sin backend. No hay usuarios reales:
 * cualquier correo y contraseña con formato válido "ingresa", y solo se guarda en
 * `sessionStorage` un usuario simulado (nombre y correo, marcado como tal). Nunca
 * se guardan contraseñas ni tokens.
 *
 * Tipo de cuenta simulado (claim `roles` del token real), según cómo empiece el correo:
 * - `cliente...` -> `["ROLE_CUSTOMER"]` (cliente del marketplace).
 * - `colaborador...` / `equipo...` -> cuenta de almacén invitada a dos almacenes con roles predefinidos (ver `portal/api/mock`).
 * - `root...` -> `["ROLE_ROOT"]` (servicio de administración `/admin`).
 * - `soporte...` -> `["ROLE_STAFF", ...]` con los permisos del rol «Soporte técnico» (consola acotada).
 * - `admin...` -> `["ROLE_ADMIN"]` (rol sin menú propio: se degrada a datos y salir).
 * - `pendiente...` -> `["ROLE_CUSTOMER"]` con una solicitud de almacén `CONFIGURATION_PENDING` (ver
 *   `seller/api/mock`): sirve para probar «Terminar configuración». Al configurar pasa a gerente.
 * - Cualquier otro -> `["ROLE_CUSTOMER","ROLE_STORE_MANAGER"]` (gerente de almacén; así el portal
 *   simulado sigue funcionando con cualquier correo, como antes).
 *
 * Casos para probar errores:
 * - Ingresar con un correo que empiece por `error` -> credenciales no válidas.
 * - Registrar `existe@autopartco.co` -> el correo ya tiene cuenta.
 * - Verificar o restablecer con el token `vencido` -> token expirado.
 */
const STORAGE_KEY = 'autopartco:sesion-simulada'
/** Marca que la cuenta simulada pasó a gerente de almacén (equivale al token nuevo tras configurar). */
const PROMOTED_KEY = 'autopartco:sesion-simulada-gerente'

/** Simula el cambio de rol a `STORE_MANAGER` al terminar la configuración del almacén. */
export function promoteMockSession(): void {
  try {
    window.sessionStorage.setItem(PROMOTED_KEY, '1')
  } catch {
    // Sin almacenamiento el cambio dura hasta recargar.
  }
}

function isPromoted(): boolean {
  try {
    return window.sessionStorage.getItem(PROMOTED_KEY) === '1'
  } catch {
    return false
  }
}

function nameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? email
  const words = local.replace(/[._-]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Cliente'
}

/** Roles simulados a partir del correo (ver la descripción de este archivo). */
export function mockRolesFor(email: string): string[] {
  const clean = email.trim().toLowerCase()
  if (clean.startsWith('pendiente')) return isPromoted() ? ['ROLE_CUSTOMER', 'ROLE_STORE_MANAGER'] : ['ROLE_CUSTOMER']
  if (clean.startsWith('cliente')) return ['ROLE_CUSTOMER']
  // Colaboradores invitados: al aceptar, la cuenta pasa a cuenta de almacén (ver `portal/api/mock`).
  if (clean.startsWith('colaborador') || clean.startsWith('equipo')) return ['ROLE_CUSTOMER', 'ROLE_STORE_MANAGER']
  if (clean.startsWith('root')) return ['ROLE_ROOT']
  if (clean.startsWith('soporte')) return ['ROLE_STAFF', 'PLATFORM_DASHBOARD_READ', 'PLATFORM_STORES_READ', 'PLATFORM_ACCOUNTS_READ', 'PLATFORM_ACCOUNTS_MANAGE', 'PLATFORM_ORDERS_READ', 'PLATFORM_APPLICATIONS_REVIEW', 'PLATFORM_MODERATION']
  if (clean.startsWith('admin')) return ['ROLE_ADMIN']
  return ['ROLE_CUSTOMER', 'ROLE_STORE_MANAGER']
}

function readStored(): Session | undefined {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as { name?: unknown; email?: unknown }
    if (typeof parsed.name !== 'string' || typeof parsed.email !== 'string') return undefined
    return { user: { name: parsed.name, email: parsed.email }, roles: mockRolesFor(parsed.email), simulated: true }
  } catch {
    return undefined
  }
}

function expired(): never {
  throw new ApiError('El enlace o código venció. Pide uno nuevo.', { status: 400, code: 'TOKEN_EXPIRED' })
}

export function createMockAuthService(): AuthService {
  // Correo del ingreso que espera el código 2FA (simulado).
  let pendingTwoFactor: string | undefined
  return {
    simulated: true,

    restore: readStored,

    async getAccessToken() {
      // Token de relleno: los servicios mock no lo validan; solo permite simular el 401 sin sesión.
      return getSession() ? 'mock-access-token' : undefined
    },

    async login({ email }) {
      await simulateLatency()
      const clean = email.trim().toLowerCase()
      if (clean.startsWith('error')) {
        throw new ApiError('Las credenciales no son válidas.', { status: 401, code: 'UNAUTHORIZED' })
      }
      // Correos que empiezan por «2fa» simulan una cuenta con verificación en dos pasos (código 123456).
      if (clean.startsWith('2fa')) {
        pendingTwoFactor = clean
        throw new TwoFactorRequiredError({ challengeId: 'mock-challenge', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() })
      }
      const session: Session = { user: { name: nameFromEmail(clean), email: clean }, roles: mockRolesFor(clean), simulated: true }
      try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session.user))
      } catch {
        // Sin almacenamiento disponible la sesión simulada dura hasta recargar.
      }
      return session
    },

    // Google entra directo; Facebook pide completar datos la primera vez (como una cuenta nueva real).
    async socialLogin(provider, _token, registration) {
      await simulateLatency()
      const email = provider === 'google' ? 'cliente.google@autopartco.test' : 'cliente.facebook@autopartco.test'
      if (provider === 'facebook' && !registration) {
        throw new ApiError('Completa tus datos para crear tu cuenta.', {
          status: 409,
          code: 'SOCIAL_REGISTRATION_REQUIRED',
          details: { email, name: 'Camila', surname: 'Rojas' },
        })
      }
      const session: Session = { user: { name: registration?.name || nameFromEmail(email), email }, roles: ['ROLE_CUSTOMER'], simulated: true }
      try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session.user))
      } catch {
        // Sin almacenamiento disponible la sesión simulada dura hasta recargar.
      }
      return session
    },

    async verifyTwoFactor(_challengeId, code) {
      await simulateLatency()
      if (code.trim() !== '123456' || !pendingTwoFactor) {
        throw new ApiError('El código no es válido o expiró.', { status: 400, code: 'INVALID_TWO_FACTOR_CODE' })
      }
      const email = pendingTwoFactor
      pendingTwoFactor = undefined
      const session: Session = { user: { name: nameFromEmail(email), email }, roles: mockRolesFor(email), simulated: true }
      try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session.user))
      } catch {
        // Sin almacenamiento disponible la sesión simulada dura hasta recargar.
      }
      return session
    },

    async resendTwoFactor() {
      await simulateLatency()
      return { challengeId: 'mock-challenge', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), retryAfterSeconds: 60 }
    },

    async logout() {
      await simulateLatency(250)
      try {
        window.sessionStorage.removeItem(STORAGE_KEY)
        window.sessionStorage.removeItem(PROMOTED_KEY)
      } catch {
        // Nada que limpiar.
      }
    },

    async register(input) {
      await simulateLatency()
      if (input.email.trim().toLowerCase() === 'existe@autopartco.co') {
        throw new ApiError('Ya existe una cuenta con este correo.', { status: 409, code: 'EMAIL_ALREADY_EXISTS' })
      }
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString().slice(0, 19)
      return {
        accountId: crypto.randomUUID(),
        personId: crypto.randomUUID(),
        accountType: 'CUSTOMER',
        state: 'PENDING_VERIFICATION',
        email: input.email.trim(),
        verificationEmailSent: true,
        verificationTokenExpiresAt: expiresAt,
      }
    },

    async verifyEmail(token) {
      await simulateLatency()
      if (token === 'vencido') expired()
      return { accountId: 'mock-account', email: 'cliente@ejemplo.co', state: 'ACTIVE', message: 'Correo verificado correctamente.' }
    },

    async unlockAccount(token) {
      await simulateLatency()
      if (token === 'vencido') expired()
      return 'Tu cuenta quedó desbloqueada. Ya puedes ingresar.'
    },

    async resendVerification() {
      await simulateLatency()
      return { message: 'Si la cuenta existe y no está verificada, te enviamos un correo.', retryAfterSeconds: 60 }
    },

    async requestPasswordRecovery() {
      await simulateLatency()
      return 'Si el correo está registrado, recibirás instrucciones para recuperar tu contraseña.'
    },

    async resetPassword(token) {
      await simulateLatency()
      if (token.trim() === 'vencido') expired()
      return 'Tu contraseña fue actualizada.'
    },
  }
}
