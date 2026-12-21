import type { FieldErrors } from '@/features/auth/lib/validation'

export function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function megabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toLocaleString('es-CO', { maximumFractionDigits: 1 })} MB`
}

/** Reparte `details` del backend (`account.email`, `store.nit`, `legalType`) por bloque. */
export function splitServerErrors(fieldErrors: Readonly<Record<string, string>>) {
  const account: FieldErrors = {}
  const store: FieldErrors = {}
  let legalType: string | undefined
  for (const [path, message] of Object.entries(fieldErrors)) {
    const [group, field] = path.split('.')
    if (group === 'account' && field) account[field] = message
    else if (group === 'store' && field) store[field] = message
    else if (group === 'legalType') legalType = message
  }
  return { account, store, legalType }
}
