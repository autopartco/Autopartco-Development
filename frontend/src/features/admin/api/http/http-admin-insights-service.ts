import { authRequest } from '@/lib/auth-request'
import type { AdminInsightsService, AuditActionOption, AuditReport, PlatformStatsReport } from '../insights-types'

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  return search.toString()
}

export function createHttpAdminInsightsService(): AdminInsightsService {
  return {
    audit: (filter) => authRequest<AuditReport>(`/admin/audit?${query({ ...filter })}`),
    auditActions: () => authRequest<AuditActionOption[]>('/admin/audit/actions'),
    platformStats: (range) => authRequest<PlatformStatsReport>(`/admin/analytics/platform?${query({ ...range })}`),
  }
}
