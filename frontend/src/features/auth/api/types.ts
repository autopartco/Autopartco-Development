/**
 * Modelo de cuentas de la UI. Contratos reales en `backend/.../core/identity`:
 * `RegisterRequest`, `RegisterResponse`, `LoginRequest`, `LoginResponse`,
 * `PasswordRecoveryRequest`, `PasswordResetRequest`, `VerifyEmailResponse` y
 * `ProfileResponse` (`GET /me/profile`).
 */

import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

export interface SessionUser {
  name: string
  email: string
}

export interface Session {
  user: SessionUser
  /**
   * Claim `roles` del access token (p. ej. `["ROLE_CUSTOMER","ROLE_STORE_MANAGER"]`). Solo decide
   * qué opciones muestra la UI (ver `lib/account-menu-items.ts`); el servidor autoriza cada petición.
   */
  roles: string[]
  /** `true` con la fuente `mock`: no hay cuenta real detrás. */
  simulated: boolean
}

/** Desafío de verificación en dos pasos: hay que enviar el código que llegó al correo (`POST /auth/login/two-factor`). */
export type TwoFactorChallenge = Omit<Schemas['TwoFactorResendResponse'], 'retryAfterSeconds' | 'expiresAt'> & {
  /** ISO; vencimiento del código. `LoginResponse` puede no traerlo (null). */
  expiresAt: string | null
}

/**
 * `login` y `socialLogin` lanzan este error cuando la cuenta tiene la verificación en dos pasos activa: no hay sesión
 * hasta validar el código con `verifyTwoFactor`.
 */
export class TwoFactorRequiredError extends Error {
  readonly challenge: TwoFactorChallenge

  constructor(challenge: TwoFactorChallenge) {
    super('Escribe el código que enviamos a tu correo.')
    this.name = 'TwoFactorRequiredError'
    this.challenge = challenge
  }
}

export type LoginInput = Schemas['LoginRequest']

/** Igual a `RegisterRequest`. `dateBirth` en formato `AAAA-MM-DD` (`LocalDate`). */
export type CustomerRegistration = Schemas['RegisterRequest']

/** `verificationTokenExpiresAt` va en hora local del servidor, sin zona. */
export type RegistrationResult = Schemas['RegisterResponse']

export type VerifyEmailResult = Schemas['VerifyEmailResponse']

/** Proveedores de ingreso social (`POST /auth/social/{provider}`). */
export type SocialProvider = 'google' | 'facebook'

/** Datos que pide el alta con proveedor social (`SocialLoginRequest.Registration`). */
export type SocialRegistration = Schemas['SocialLoginRequestRegistration']

/** `details` de 409 `SOCIAL_REGISTRATION_REQUIRED`: datos del proveedor para prellenar. */
export interface SocialPrefill {
  email: string
  name: string | null
  surname: string | null
}

export interface AuthService {
  readonly simulated: boolean
  /** Sesión que se puede recuperar al cargar la página: la simulada de sessionStorage o la cookie de refresh (http). */
  restore(): Session | undefined | Promise<Session | undefined>
  login(input: LoginInput): Promise<Session>
  /**
   * Canjea el token del proveedor. 409 `SOCIAL_REGISTRATION_REQUIRED` (cuenta nueva: repetir con `registration`),
   * 409 `SOCIAL_LINK_REQUIRED` (el correo ya tiene cuenta: ingresar con contraseña), 404 `SOCIAL_PROVIDER_DISABLED`.
   */
  socialLogin(provider: SocialProvider, token: string, registration?: SocialRegistration): Promise<Session>
  logout(): Promise<void>
  register(input: CustomerRegistration): Promise<RegistrationResult>
  /** `POST /auth/verify-email` con el token del enlace en el cuerpo. */
  verifyEmail(token: string): Promise<VerifyEmailResult>
  /** `POST /auth/unlock`: desbloquea la cuenta con el token del enlace del correo. Devuelve el mensaje del servidor. */
  unlockAccount(token: string): Promise<string>
  /**
   * `POST /auth/verify-email/resend`: nuevo enlace y código (invalida los anteriores). La respuesta es la misma exista o
   * no la cuenta; `retryAfterSeconds` es la espera antes de volver a pedirlo (el backend limita a 5 por hora).
   */
  resendVerification(email: string): Promise<Schemas['ResendVerificationResponse']>
  /** Valida el código 2FA del desafío y abre la sesión. */
  verifyTwoFactor(challengeId: string, code: string): Promise<Session>
  /** Pide otro código 2FA: devuelve un desafío nuevo (el anterior deja de servir) y la espera para volver a pedirlo. */
  resendTwoFactor(challengeId: string): Promise<Schemas['TwoFactorResendResponse']>
  /** Devuelve el mensaje del servidor (es el mismo exista o no la cuenta). */
  requestPasswordRecovery(email: string): Promise<string>
  resetPassword(token: string, password: string): Promise<string>
  /**
   * Access token vigente para llamar a otros servicios autenticados (lo renueva si está por vencer),
   * o `undefined` si no hay sesión. Solo se entrega al llamador: no se guarda en ningún almacenamiento.
   */
  getAccessToken(): Promise<string | undefined>
}
