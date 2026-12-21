import { simulateLatency } from '@/lib/api'
import { haversineKm } from '../../lib/geo'
import type { CoverageCity, CoverageService } from '../types'
import { MOCK_BRANCHES, MOCK_CITIES } from './mock-locations'

const RADIUS_KM = 30

/** Cobertura simulada a partir de las sedes de prueba; la lista de espera solo espera. */
export function createMockCoverageService(): CoverageService {
  return {
    async getCoverage(point) {
      await simulateLatency(200)
      const cities: CoverageCity[] = MOCK_CITIES.map((city) => ({
        city: city.name,
        department: city.department ?? '',
        branches: MOCK_BRANCHES.filter((branch) => branch.cityId === city.id).length,
      }))
        .filter((city) => city.branches > 0)
        .sort((a, b) => b.branches - a.branches)
      if (!point) return { radiusKm: RADIUS_KM, cities, point: null }
      let best: { cityId: string; km: number } | undefined
      for (const branch of MOCK_BRANCHES) {
        const km = haversineKm(point, branch.point)
        if (!best || km < best.km) best = { cityId: branch.cityId, km }
      }
      const city = best && MOCK_CITIES.find((item) => item.id === best.cityId)
      const nearest =
        best && city ? { city: city.name, department: city.department ?? '', distanceKm: Math.round(best.km * 10) / 10 } : null
      return { radiusKm: RADIUS_KM, cities, point: { covered: nearest !== null && nearest.distanceKm <= RADIUS_KM, nearest } }
    },

    async joinWaitlist() {
      await simulateLatency(400)
    },

    async unsubscribe() {
      await simulateLatency(300)
    },
  }
}
