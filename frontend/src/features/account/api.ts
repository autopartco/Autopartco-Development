import type { RequestOptions } from '@/lib/api'
import { authRequest, authBlob } from '@/lib/auth-request'
import type { components } from '@/lib/api-schema'

/**
 * «Mi cuenta», igual para todos los roles. Contratos en `core/identity/web` (`MeController`,
 * `AccountManagementController`, `TwoFactorSettingsController`) y `core/settings/SettingsController`.
 */

type Schemas = components['schemas']

/** `passwordSet` `false`: cuenta creada con Google que aún no tiene contraseña; la crea con el enlace de recuperación. */
export type Profile = Schemas['ProfileResponse']

export type ProfileUpdate = Schemas['ProfileUpdateRequest']

export type AccountSettings = Omit<Schemas['AccountSettings'], 'preferences'> & {
  /** El esquema tipa `theme` como `string`; el servidor solo acepta estos tres. */
  preferences: Omit<Schemas['AccountSettingsPreferences'], 'theme'> & { theme: 'system' | 'light' | 'dark' }
}

/** Parche parcial: solo las claves que cambian (`PATCH /account/settings`). */
export type SettingsPatch = {
  security?: { loginAlerts?: boolean }
  notifications?: Partial<AccountSettings['notifications']>
  preferences?: Partial<AccountSettings['preferences']>
}

export type AccountSession = Schemas['AccountSessionResponse']

/** Respuesta de pedir un código por correo (cambio de correo y verificación en dos pasos). */
export type CodeRequest = Schemas['AccountManagementServiceEmailChangeRequested']

export type LinkedIdentity = Schemas['AccountManagementServiceLinkedIdentity']

export type DeletionRequest = Omit<Schemas['AccountManagementServiceDeletionRequest'], 'status'> & {
  /** El esquema tipa `status` como `string`. */
  status: 'PENDING' | 'CANCELLED' | 'COMPLETED' | 'REJECTED'
}

export type SavedAddress = Schemas['PersonAddressResponse']

async function call<T>(path: string, options: Omit<RequestOptions, 'token'> = {}): Promise<T> {
  return authRequest<T>(path, options)
}

// ------------------------------------------------------------------ perfil y ajustes

export async function getProfile(): Promise<Profile> {
  return call<Profile>('/me/profile')
}

export async function updateProfile(input: ProfileUpdate): Promise<Profile> {
  return call<Profile>('/me/profile', { method: 'PATCH', body: input })
}

export async function getSettings(): Promise<AccountSettings> {
  return call<AccountSettings>('/account/settings')
}

export async function patchSettings(patch: SettingsPatch): Promise<AccountSettings> {
  return call<AccountSettings>('/account/settings', { method: 'PATCH', body: patch })
}

// ------------------------------------------------------------------ seguridad

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  // `include`: envía la cookie de refresh para que el servidor conserve esta sesión y cierre las demás.
  await call<void>('/me/password', { method: 'POST', body: { currentPassword, newPassword }, credentials: 'include' })
}

export async function requestEmailChange(newEmail: string, currentPassword?: string): Promise<CodeRequest> {
  return call<CodeRequest>('/me/email', { method: 'POST', body: { newEmail, currentPassword: currentPassword || undefined } })
}

export async function confirmEmailChange(newEmail: string, code: string): Promise<void> {
  await call<void>('/me/email/confirm', { method: 'POST', body: { newEmail, code } })
}

export async function listSessions(): Promise<AccountSession[]> {
  return call<AccountSession[]>('/me/sessions')
}

export async function revokeSession(sessionId: string): Promise<void> {
  await call<void>(`/me/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' })
}

export async function requestTwoFactor(action: 'ENABLE' | 'DISABLE'): Promise<CodeRequest> {
  return call<CodeRequest>('/account/settings/two-factor/request', { method: 'POST', body: { action } })
}

export async function confirmTwoFactor(code: string, action: 'ENABLE' | 'DISABLE'): Promise<{ enabled: boolean }> {
  return call<{ enabled: boolean }>('/account/settings/two-factor/confirm', { method: 'POST', body: { code, action } })
}

export async function disableTwoFactorWithPassword(password: string): Promise<{ enabled: boolean }> {
  return call<{ enabled: boolean }>('/account/settings/two-factor/disable', { method: 'POST', body: { password } })
}

export async function listIdentities(): Promise<LinkedIdentity[]> {
  return call<LinkedIdentity[]>('/me/identities')
}

export async function unlinkIdentity(provider: string, currentPassword: string): Promise<void> {
  await call<void>(`/me/identities/${encodeURIComponent(provider)}/unlink`, { method: 'POST', body: { currentPassword } })
}

// ------------------------------------------------------------------ direcciones

export async function listAddresses(): Promise<SavedAddress[]> {
  return call<SavedAddress[]>('/me/addresses')
}

export async function deleteAddress(id: string): Promise<void> {
  await call<void>(`/me/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

// ------------------------------------------------------------------ privacidad

export async function exportData(): Promise<Blob> {
  return authBlob('/me/data-export')
}

export async function getDeletionRequest(): Promise<DeletionRequest | null> {
  // 204 sin cuerpo cuando nunca hubo solicitud.
  return (await call<DeletionRequest | undefined>('/me/deletion-request')) ?? null
}

export async function requestDeletion(currentPassword: string, reason: string): Promise<DeletionRequest> {
  return call<DeletionRequest>('/me/deletion-request', { method: 'POST', body: { currentPassword: currentPassword || undefined, reason: reason || undefined } })
}

export async function cancelDeletion(): Promise<void> {
  await call<void>('/me/deletion-request', { method: 'DELETE' })
}
