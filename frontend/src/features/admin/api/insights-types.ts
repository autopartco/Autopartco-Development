import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Contratos de `AuditAdminController` (`/admin/audit`) y `PlatformAnalyticsController#platform`
 * (`/admin/analytics/platform`). Solo ROOT.
 */

/** `occurredAt`: ISO con zona. */
export type AuditEntry = Schemas['AuditQueriesEntry']

export type AuditReport = Schemas['AuditQueriesReport']

export interface AuditQuery {
  from: string
  to: string
  action?: string
  entityType?: string
  actor?: string
  page: number
  size: number
}

export type AuditActionOption = Schemas['AuditQueriesActionOption']

export type StatsGranularity = 'DAY' | 'WEEK' | 'MONTH'

export type StatCount = Schemas['PlatformStatsCount']

type Stats = Schemas['PlatformStatsReport']

/**
 * El esquema declara las series como mapas sin forma (`{ [key: string]: unknown }[]`); aquí se tipan a mano con los
 * campos que emite `PlatformAnalyticsController`. `verifiedRate` es una fracción 0..1.
 */
export type PlatformStatsReport = Omit<Stats, 'traffic' | 'accounts' | 'access'> & {
  traffic: Omit<Stats['traffic'], 'series'> & { series: { date: string; visits: number; visitors: number }[] }
  accounts: Omit<Stats['accounts'], 'series'> & { series: { date: string; created: number }[] }
  access: Omit<Stats['access'], 'series'> & { series: { date: string; logins: number; failed: number }[] }
}

export interface AdminInsightsService {
  audit(query: AuditQuery): Promise<AuditReport>
  auditActions(): Promise<AuditActionOption[]>
  platformStats(range: { from: string; to: string; granularity: StatsGranularity }): Promise<PlatformStatsReport>
}
