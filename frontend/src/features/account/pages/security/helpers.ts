import { invalidateAsync } from '@/lib/use-async'
import { ApiError } from '@/lib/api'

export const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/
export const PROVIDER_LABEL: Record<string, string> = { google: 'Google', facebook: 'Facebook' }

export function message(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback
}

export function refresh() {
  invalidateAsync('portal:account:')
}

export function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
