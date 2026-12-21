import { pluralize } from '@/lib/format'
import type { AsyncResult } from '@/lib/use-async'
import type { Tone } from '@/features/portal/lib/labels'
import { DAY_MS, startOfDay, timeOf } from '../../lib/labels'

export const TONE_TEXT: Record<Tone, string> = {
  danger: 'text-ap-danger',
  warning: 'text-ap-warning',
  info: 'text-ap-info',
  success: 'text-ap-success',
  neutral: 'text-ap-ink',
}

/** Días completos desde el envío (0 = hoy). */
export function daysWaiting(createdAt: string): number {
  return Math.max(0, Math.round((startOfDay(Date.now()) - startOfDay(timeOf(createdAt))) / DAY_MS))
}

export const waitingLabel = (days: number) => (days === 0 ? 'Enviada hoy' : `Espera hace ${pluralize(days, 'día', 'días')}`)

export interface ReviewItem {
  key: string
  result: AsyncResult<unknown>
  what: string
  count?: number
  title: string
  detail: string
  tone: Tone
  to: string
  cta: string
}
