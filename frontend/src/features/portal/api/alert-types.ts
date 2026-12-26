import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Alertas del almacén (fase 2). Contratos de `/stores/{id}/alerts` (permiso `STORE_READ`) y de
 * `/stores/{id}/alert-preferences` (permiso `ALERT_MANAGE`).
 */

export type AlertType = 'SALES_DROP' | 'STOCKOUT_SOON' | 'STOCKOUT' | 'CUSTOMER_AT_RISK' | 'DEAD_STOCK'
export type AlertSeverity = 'INFO' | 'WARNING' | 'CRITICAL'
export type AlertStatusFilter = 'open' | 'unread' | 'all'

export const ALERT_TYPES: AlertType[] = ['SALES_DROP', 'STOCKOUT_SOON', 'STOCKOUT', 'CUSTOMER_AT_RISK', 'DEAD_STOCK']

/** El `payload` depende del tipo; todos los campos se leen con tolerancia (el servidor puede añadir más). */
export type StoreAlert = Omit<Schemas['AlertResponse'], 'type' | 'severity'> & {
  type: AlertType
  severity: AlertSeverity
}

export type AlertSummary = Schemas['AlertSummaryResponse']

export type AlertPatch = Schemas['AlertUpdateRequest']

/** Umbral por tipo: `SALES_DROP {ratio}`, `STOCKOUT_SOON {days}`, `DEAD_STOCK {days}`; el resto, `null`. */
export type AlertPreference = Omit<Schemas['AlertPreferenceResponse'], 'type' | 'threshold'> & {
  type: AlertType
  threshold: Record<string, number> | null
}
