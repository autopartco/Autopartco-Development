import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

export type SalesSummary = Schemas['SalesSummary']

/**
 * `GET /stores/{id}/dashboard` (`DashboardResponse`). `branchId`: sucursal a la que corresponden `sales` e
 * `inventory` (`null` = todo el almacén); plan, uso y suscripción son siempre del almacén.
 */
export type Dashboard = Schemas['DashboardResponse']
