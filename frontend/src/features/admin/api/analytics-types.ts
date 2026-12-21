import type { components } from '@/lib/api-schema'
import type { CustomerSegmentCode } from '@/features/portal/api/analytics-types'

type Schemas = components['schemas']

/** Inteligencia comercial de la plataforma (`/admin/analytics`, solo administración). */

/**
 * `stores`: almacenes distintos donde compró. `marketingEmail`/`marketingWhatsapp`: autorización de la persona para
 * recibir mensajes comerciales (Ley 1581).
 */
export type AdminCustomer = Schemas['PlatformCustomerReportCustomer']

/** `GET /admin/analytics/customers?segment?&page=1&size=50`. Páginas desde 1. */
export type AdminCustomerReport = Schemas['PlatformCustomerReport']

export interface AdminCustomerQuery {
  segment?: CustomerSegmentCode
  page: number
  size: number
}

export type SearchQueryStat = Schemas['SearchReportQueryCount']

export type UnmetQueryStat = Schemas['SearchReportUnmetQuery']

export type VehicleSearchStat = Schemas['SearchReportVehicleCount']

export type MunicipalitySearchStat = Schemas['SearchReportMunicipalityCount']

/** `GET /admin/analytics/searches?from&to`. 400 `INVALID_RANGE`. `unmetRate` es una fracción 0..1. */
export type SearchReport = Schemas['SearchReport']

export interface AdminAnalyticsService {
  customers(query: AdminCustomerQuery): Promise<AdminCustomerReport>
  searches(range: { from: string; to: string }): Promise<SearchReport>
}
