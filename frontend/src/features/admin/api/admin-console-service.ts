import { authRequest } from '@/lib/auth-request'
import type { AdminConsoleService } from './console-types'

const id = (value: string) => encodeURIComponent(value)

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(name, String(value))
  const text = search.toString()
  return text ? `?${text}` : ''
}

/** Controladores `AdminMeController`, `AnomaliesAdminController`, `SupportAdminController`, `OrdersAdminController` y `StaffAdminController`. */
function createHttpService(): AdminConsoleService {
  return {
    me: () => authRequest('/admin/me'),
    paymentRisk: ({ decision, status, q, page, size }) => authRequest(`/admin/payment-risk${query({ decision, status, q, page, size })}`),
    paymentRiskSummary: () => authRequest('/admin/payment-risk/summary'),
    markRiskOutcome: (assessmentId, outcome) => authRequest(`/admin/payment-risk/${assessmentId}/outcome`, { method: 'POST', body: { outcome } }),
    models: () => authRequest('/admin/ml/models'),
    rescoreModel: (code) => authRequest(`/admin/ml/models/${id(code)}/score`, { method: 'POST' }),
    stores: ({ q, state, page, size }) => authRequest(`/admin/stores${query({ q, state, page, size })}`),
    store: (storeId) => authRequest(`/admin/stores/${id(storeId)}`),
    accounts: ({ q, type, state, page, size }) => authRequest(`/admin/accounts${query({ q, type, state, page, size })}`),
    account: (accountId) => authRequest(`/admin/accounts/${id(accountId)}`),
    lockAccount: (accountId) => authRequest(`/admin/accounts/${id(accountId)}/lock`, { method: 'POST' }),
    unlockAccount: (accountId) => authRequest(`/admin/accounts/${id(accountId)}/unlock`, { method: 'POST' }),
    revokeSessions: (accountId) => authRequest(`/admin/accounts/${id(accountId)}/revoke-sessions`, { method: 'POST' }),
    orders: ({ q, status, page, size }) => authRequest(`/admin/orders${query({ q, status, page, size })}`),
    order: (orderId) => authRequest(`/admin/orders/${id(orderId)}`),
    payments: ({ q, status, provider, page, size }) => authRequest(`/admin/payments${query({ q, status, provider, page, size })}`),
    staffMembers: () => authRequest('/admin/staff'),
    addStaffMember: (input) => authRequest('/admin/staff', { method: 'POST', body: input }),
    updateStaffMember: (accountId, change) => authRequest(`/admin/staff/${id(accountId)}`, { method: 'PATCH', body: change }),
    removeStaffMember: (accountId) => authRequest(`/admin/staff/${id(accountId)}`, { method: 'DELETE' }),
    staffRoles: () => authRequest('/admin/staff/roles'),
    createStaffRole: (input) => authRequest('/admin/staff/roles', { method: 'POST', body: input }),
    updateStaffRole: (roleId, input) => authRequest(`/admin/staff/roles/${id(roleId)}`, { method: 'PUT', body: input }),
    deleteStaffRole: (roleId) => authRequest(`/admin/staff/roles/${id(roleId)}`, { method: 'DELETE' }),
    staffPermissions: () => authRequest('/admin/staff/permissions'),
  }
}

let service: AdminConsoleService | undefined

export function getAdminConsoleService(): AdminConsoleService {
  service ??= createHttpService()
  return service
}
