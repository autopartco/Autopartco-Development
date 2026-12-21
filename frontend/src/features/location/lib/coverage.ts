import type { CoverageInfo, GeoPoint, MapArea } from '../api/types'

/** Lado máximo (grados) de un área de zona para tomar su centro como la ubicación del comprador. */
const LOCAL_AREA_SPAN = 1.5

/**
 * Punto con el que se evalúa la cobertura: la ubicación exacta o el centro de un área local (ciudad o barrio).
 * Colombia completa o un departamento no tienen punto: su centro no representa al comprador.
 */
export function coveragePoint(area: MapArea): GeoPoint | undefined {
  if (area.precision === 'exact') return area.user
  const { south, west, north, east } = area.bounds
  return north - south <= LOCAL_AREA_SPAN && east - west <= LOCAL_AREA_SPAN ? area.center : undefined
}

/** "Bogotá, Medellín, Cali y 3 más" (hasta 3 nombres). */
export function citiesSummary(info: CoverageInfo | undefined): string | undefined {
  const names = info?.cities.map((city) => city.city) ?? []
  if (names.length === 0) return undefined
  const shown = names.slice(0, 3)
  const rest = names.length - shown.length
  if (rest > 0) return `${shown.join(', ')} y ${rest} más`
  return shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} y ${shown.at(-1)}`
}
