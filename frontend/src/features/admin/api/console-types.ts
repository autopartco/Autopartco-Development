import type { components } from '@/lib/api-schema'
import type { Page } from '@/features/portal/api/types'

type Schemas = components['schemas']

/**
 * Secciones de la consola ampliada (`/api/v1/admin`): acceso, pagos atípicos, modelos, almacenes, cuentas, pedidos,
 * pagos y equipo de plataforma. Fechas ISO; importes en COP.
 */

export type PlatformPermission =
  | 'PLATFORM_DASHBOARD_READ'
  | 'PLATFORM_APPLICATIONS_REVIEW'
  | 'PLATFORM_STORES_READ'
  | 'PLATFORM_ACCOUNTS_READ'
  | 'PLATFORM_ACCOUNTS_MANAGE'
  | 'PLATFORM_ORDERS_READ'
  | 'PLATFORM_PAYMENT_RISK_REVIEW'
  | 'PLATFORM_CATALOG_MANAGE'
  | 'PLATFORM_PLANS_MANAGE'
  | 'PLATFORM_PROMOTIONS_MANAGE'
  | 'PLATFORM_ADS_MANAGE'
  | 'PLATFORM_MODERATION'
  | 'PLATFORM_ANALYTICS_READ'
  | 'PLATFORM_AUDIT_READ'

/** `GET /admin/me`. El esquema declara `permissions: string[]`; se acota al catálogo conocido. */
export type AdminMe = Omit<Schemas['AdminMeControllerAdminMe'], 'permissions'> & { permissions: PlatformPermission[] }

// ---- Pagos atípicos ----------------------------------------------------------------------------------------------

export type RiskDecision = 'ALLOW' | 'REVIEW' | 'DENY'
export type RiskOutcome = 'LEGIT' | 'FRAUD_CONFIRMED' | 'CHARGEBACK' | 'FRIENDLY_FRAUD' | 'UNKNOWN'

/**
 * `riskScore`: 0..1 (en `payment_anomaly`, puntuación de anomalía de Isolation Forest). El esquema declara
 * `decision` y `outcome` como `string`; se acotan a las uniones conocidas.
 */
export type RiskAssessment = Omit<Schemas['PaymentRiskAdminAssessment'], 'decision' | 'outcome'> & {
  decision: RiskDecision
  outcome: RiskOutcome | null
}

export type RiskSummary = Schemas['PaymentRiskAdminSummary']

export interface RiskQuery {
  decision?: string
  status?: 'PENDING' | 'REVIEWED' | ''
  q?: string
  page: number
  size: number
}

// ---- Modelos -----------------------------------------------------------------------------------------------------

export type MlModel = Schemas['MlModelsAdminModelView']

/** `POST /admin/ml/models/{code}/score` (solo root): recálculo inmediato de un modelo. */
export type MlRescore = Omit<Schemas['MlScoringJobsRescore'], 'status'> & { status: 'SUCCEEDED' | 'FAILED' }

// ---- Almacenes ---------------------------------------------------------------------------------------------------

export type AdminStoreRow = Schemas['StoresAdminStoreRow']

export type AdminStoreDetail = Schemas['StoresAdminStoreDetail']

// ---- Cuentas -----------------------------------------------------------------------------------------------------

export type AccountTypeCode = 'CUSTOMER' | 'STORE_MANAGER' | 'STAFF' | 'ROOT'

/** El esquema declara `type: string`; se acota a `AccountTypeCode`. */
export type AdminAccountRow = Omit<Schemas['AccountsAdminAccountRow'], 'type'> & { type: AccountTypeCode }

export type AdminAccountDetail = Omit<Schemas['AccountsAdminAccountDetail'], 'account'> & { account: AdminAccountRow }

// ---- Pedidos y pagos ---------------------------------------------------------------------------------------------

export type AdminOrderRow = Schemas['OrdersAdminOrderRow']

export type AdminOrderDetail = Schemas['OrdersAdminOrderDetail']

export type AdminPaymentRow = Schemas['OrdersAdminPaymentRow']

// ---- Equipo ------------------------------------------------------------------------------------------------------

/** El esquema declara `code: string`; se acota a `PlatformPermission`. */
export type StaffPermission = Omit<Schemas['PlatformStaffPermission'], 'code'> & { code: PlatformPermission }

export type StaffRole = Omit<Schemas['PlatformStaffRole'], 'permissions'> & { permissions: PlatformPermission[] }

export type StaffMember = Schemas['PlatformStaffMember']

export type NewStaffMember = Schemas['StaffAdminControllerNewMemberRequest']

export type StaffRoleInput = Omit<Schemas['StaffAdminControllerRoleRequest'], 'permissions'> & {
  permissions?: PlatformPermission[] | null
}

export interface ListQuery {
  q?: string
  page: number
  size: number
}

export interface AdminConsoleService {
  me(): Promise<AdminMe>
  paymentRisk(query: RiskQuery): Promise<Page<RiskAssessment>>
  paymentRiskSummary(): Promise<RiskSummary>
  markRiskOutcome(id: number, outcome: RiskOutcome): Promise<void>
  models(): Promise<MlModel[]>
  rescoreModel(code: string): Promise<MlRescore>
  stores(query: ListQuery & { state?: string }): Promise<Page<AdminStoreRow>>
  store(storeId: string): Promise<AdminStoreDetail>
  accounts(query: ListQuery & { type?: string; state?: string }): Promise<Page<AdminAccountRow>>
  account(accountId: string): Promise<AdminAccountDetail>
  lockAccount(accountId: string): Promise<void>
  unlockAccount(accountId: string): Promise<void>
  revokeSessions(accountId: string): Promise<void>
  orders(query: ListQuery & { status?: string }): Promise<Page<AdminOrderRow>>
  order(orderId: string): Promise<AdminOrderDetail>
  payments(query: ListQuery & { status?: string; provider?: string }): Promise<Page<AdminPaymentRow>>
  staffMembers(): Promise<StaffMember[]>
  addStaffMember(input: NewStaffMember): Promise<StaffMember>
  updateStaffMember(accountId: string, change: { roleId?: string; active?: boolean }): Promise<StaffMember>
  removeStaffMember(accountId: string): Promise<void>
  staffRoles(): Promise<StaffRole[]>
  createStaffRole(input: StaffRoleInput): Promise<StaffRole>
  updateStaffRole(roleId: string, input: StaffRoleInput): Promise<StaffRole>
  deleteStaffRole(roleId: string): Promise<void>
  staffPermissions(): Promise<StaffPermission[]>
}
