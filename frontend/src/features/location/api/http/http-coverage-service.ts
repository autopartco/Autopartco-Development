import { apiRequest } from '@/lib/api'
import { roundAreaCoord } from '@/lib/area-cookie'
import type { CoverageInfo, CoverageService } from '../types'

/** `GET /marketplace/coverage` y la lista de espera (públicos). El punto sale redondeado a 0,01° (~1 km). */
export function createHttpCoverageService(): CoverageService {
  return {
    async getCoverage(point) {
      const query = point
        ? `?${new URLSearchParams({ lat: String(roundAreaCoord(point.lat)), lng: String(roundAreaCoord(point.lng)) })}`
        : ''
      return apiRequest<CoverageInfo>(`/marketplace/coverage${query}`)
    },

    async joinWaitlist(request) {
      await apiRequest<void>('/marketplace/coverage/waitlist', { method: 'POST', body: request })
    },

    async unsubscribe(token) {
      await apiRequest<void>('/marketplace/coverage/waitlist/unsubscribe', { method: 'POST', body: { token } })
    },
  }
}
