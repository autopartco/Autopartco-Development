import type { Plan } from './subscription'
import type { SubscriptionStatus } from './stores'

export interface SalesSummary {
  ordersThisMonth: number
  revenueThisMonth: number
  pendingOrders: number
  preparingOrders: number
}

/** `GET /stores/{id}/dashboard` (`DashboardResponse`). Los tres últimos campos son aditivos (plan §4.3). */
export interface Dashboard {
  storeId: string
  storeName: string
  storeStatus: string
  plan: Plan
  selectedPlan: Plan | null
  setupRequired: boolean
  subscriptionExpired: boolean
  trialEndsAt: string | null
  paidThrough: string | null
  maxBranches: number | null
  maxProducts: number | null
  maxUsers: number | null
  capabilities: string[]
  usage: { branches: number; products: number; users: number }
  sales: SalesSummary
  subscriptionStatus?: SubscriptionStatus
  daysRemaining?: number | null
  inventory?: { listings: number; outOfStock: number; lowStock: number }
  /** Sucursal a la que corresponden `sales` e `inventory` (`null` = todo el almacén). Plan, uso y suscripción son siempre del almacén. */
  branchId?: string | null
}
