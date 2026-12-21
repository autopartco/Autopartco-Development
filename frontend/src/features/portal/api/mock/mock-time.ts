export const DAY = 24 * 60 * 60 * 1000

/** `LocalDateTime` ISO sin zona, relativo a hoy. */
export function isoFromNow(days: number, hour = 10): string {
  const date = new Date(Date.now() + days * DAY)
  date.setHours(hour, 0, 0, 0)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`
}

/** Mismas reglas que `Date.parse` para fechas locales sin zona. */
export function time(value: string): number {
  return new Date(value).getTime()
}
