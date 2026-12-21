import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MAP_AREA } from '../location-store'
import type { CoverageInfo, MapArea } from '../api/types'
import { createMockCoverageService } from '../api/mock/mock-coverage-service'
import { citiesSummary, coveragePoint } from './coverage'

const zone = (label: string, lat: number, lng: number, half: number): MapArea => ({
  label,
  precision: 'zone',
  center: { lat, lng },
  bounds: { south: lat - half, north: lat + half, west: lng - half, east: lng + half },
})

const MONTERIA = zone('Montería, Córdoba', 8.75, -75.88, 0.1)
const BOGOTA = zone('Bogotá', 4.65, -74.08, 0.2)
const ANTIOQUIA = zone('Antioquia', 7, -75.5, 1.6)

describe('coveragePoint', () => {
  it('no evalúa Colombia ni un departamento', () => {
    expect(coveragePoint(DEFAULT_MAP_AREA)).toBeUndefined()
    expect(coveragePoint(ANTIOQUIA)).toBeUndefined()
  })

  it('usa el centro de un área local y la ubicación exacta', () => {
    expect(coveragePoint(MONTERIA)).toEqual({ lat: 8.75, lng: -75.88 })
    const user = { lat: 8.7512, lng: -75.8811 }
    expect(coveragePoint({ ...DEFAULT_MAP_AREA, precision: 'exact', user })).toBe(user)
  })
})

describe('citiesSummary', () => {
  const info = (names: string[]): CoverageInfo => ({
    radiusKm: 30,
    point: null,
    cities: names.map((city) => ({ city, department: '', branches: 1 })),
  })

  it('muestra hasta tres ciudades y cuántas faltan', () => {
    expect(citiesSummary(info([]))).toBeUndefined()
    expect(citiesSummary(info(['Bogotá']))).toBe('Bogotá')
    expect(citiesSummary(info(['Bogotá', 'Cali']))).toBe('Bogotá y Cali')
    expect(citiesSummary(info(['Bogotá', 'Cali', 'Medellín', 'Pereira', 'Bucaramanga']))).toBe('Bogotá, Cali, Medellín y 2 más')
  })
})

describe('servicio de cobertura simulado', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('Montería queda fuera de cobertura y Bogotá dentro', async () => {
    vi.stubGlobal('window', { setTimeout: (run: () => void) => run() })
    const service = createMockCoverageService()

    const monteria = await service.getCoverage(coveragePoint(MONTERIA))
    expect(monteria.point?.covered).toBe(false)
    expect(monteria.point?.nearest?.distanceKm).toBeGreaterThan(30)

    const bogota = await service.getCoverage(coveragePoint(BOGOTA))
    expect(bogota.point?.covered).toBe(true)

    const all = await service.getCoverage()
    expect(all.point).toBeNull()
    expect(all.cities.length).toBeGreaterThan(0)
  })
})
