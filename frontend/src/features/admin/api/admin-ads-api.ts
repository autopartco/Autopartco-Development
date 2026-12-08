import type { AdCampaign, AdCampaignStatus, AdPlacementPrice } from '@/features/portal/api/ads-api'
import { authRequest } from '@/lib/auth-request'

const enc = encodeURIComponent

/** Moderación y tarifas de publicidad (`/admin/ads`, solo ROOT). */
export const adminAdsApi = {
  list: (status?: AdCampaignStatus, storeId?: string) => {
    const query = new URLSearchParams()
    if (status) query.set('status', status)
    if (storeId) query.set('storeId', storeId)
    const text = query.toString()
    return authRequest<AdCampaign[]>(`/admin/ads/campaigns${text ? `?${text}` : ''}`)
  },
  reject: (id: string, reason: string) => authRequest<AdCampaign>(`/admin/ads/campaigns/${enc(id)}/reject`, { method: 'POST', body: { reason } }),
  pause: (id: string) => authRequest<AdCampaign>(`/admin/ads/campaigns/${enc(id)}/pause`, { method: 'POST' }),
  resume: (id: string) => authRequest<AdCampaign>(`/admin/ads/campaigns/${enc(id)}/resume`, { method: 'POST' }),
  prices: () => authRequest<AdPlacementPrice[]>('/admin/ads/prices'),
  savePrices: (prices: AdPlacementPrice[]) => authRequest<AdPlacementPrice[]>('/admin/ads/prices', { method: 'PUT', body: { prices } }),
}
