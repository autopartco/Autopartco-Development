const dayFormat = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })

/** Fecha de un `<input type="date">` para el chip de filtro: `2026-12-04` → «4 dic 2026» (local, sin desfase). */
export function formatFilterDay(value: string): string {
  const [year, month, day] = value.split('-').map(Number)
  return year && month && day ? dayFormat.format(new Date(year, month - 1, day)) : value
}
