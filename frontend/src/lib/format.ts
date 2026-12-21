const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

const numberFormatter = new Intl.NumberFormat('es-CO')

/** Formatea un valor en pesos colombianos tal como llega del servidor. */
export function formatCOP(value: number): string {
  return copFormatter.format(value)
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

const shortDateTimeFormatter = new Intl.DateTimeFormat('es-CO', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Bogota',
})

/**
 * Fecha y hora corta de listas: «4 dic, 15:00» (hora de Colombia). Los `LocalDateTime` del API llegan sin zona
 * y se leen como hora de Bogotá (UTC−5, sin horario de verano). Vacío o inválido: «—».
 */
export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const zoned = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso) || !iso.includes('T') ? iso : `${iso}-05:00`
  const date = new Date(zoned)
  if (Number.isNaN(date.getTime())) return '—'
  const parts = shortDateTimeFormatter.formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('day')} ${part('month').replace('.', '')}, ${part('hour')}:${part('minute')}`
}

/** "1 repuesto" / "12 repuestos". */
export function pluralize(count: number, singular: string, plural: string): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`
}

/** Iniciales para avatares de tiendas sin logo. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => word.length > 2)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')
}

/** "SUSPENSION_Y_DIRECCION" -> "Suspensión y dirección" aproximado: el API solo trae el código. */
export function humanizeCode(code: string): string {
  const words = code.replace(/[_-]+/g, ' ').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const dateFormatter = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' })
const dateTimeFormatter = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' })

/** Fecha corta es-CO. Los `LocalDateTime` del API no traen zona: se leen como hora local. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  return dateFormatter.format(new Date(value))
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  return dateTimeFormatter.format(new Date(value))
}

/** "1 día" / "12 días". */
export function formatDays(days: number): string {
  return `${days} ${days === 1 ? 'día' : 'días'}`
}
