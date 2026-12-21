import { getProfile } from '@/features/account/api'
import { useAsync } from '@/lib/use-async'

export type Phase = 'sede' | 'hora' | 'datos' | 'confirmar' | 'listo'

export const BOOKING_PARAMS = ['agendar', 'sede', 'dia', 'hora'] as const

export const PHASE_TITLE: Record<Phase, string> = {
  sede: 'Elige la sede',
  hora: 'Elige el día y la hora',
  datos: 'Tu vehículo y tu contacto',
  confirmar: 'Revisa y confirma',
  listo: 'Cita solicitada',
}

export function validStart(value: string | null): string | undefined {
  return value && !Number.isNaN(new Date(value).getTime()) ? value : undefined
}

/** Teléfono del perfil para precargar el contacto; solo se pide con sesión y en los pasos que lo usan. */
export function useProfilePhone(enabled: boolean): { phone: string; loading: boolean } {
  const result = useAsync(enabled ? 'portal:booking-profile-phone' : 'portal:booking-profile-off', () =>
    enabled ? getProfile().then((profile) => profile.numberPhone ?? '').catch(() => '') : Promise.resolve(''),
  )
  return { phone: result.status === 'success' && !result.isStale ? (result.data ?? '') : '', loading: enabled && result.status === 'loading' }
}
