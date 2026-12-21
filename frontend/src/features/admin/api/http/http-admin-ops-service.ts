import { authRequest } from '@/lib/auth-request'
import type { AdminCategory, AdminManufacturer, AdminOpsService, AdminPlan } from '../ops-types'

const id = (value: string) => encodeURIComponent(value)

/** `PlanAdminController` y `CatalogAdminController`. */
export function createHttpAdminOpsService(): AdminOpsService {
  return {
    simulated: false,
    plans: () => authRequest<AdminPlan[]>('/admin/plans'),
    createPlan: (input) => authRequest<AdminPlan>('/admin/plans', { method: 'POST', body: input }),
    updatePlan: (planId, input) => authRequest<AdminPlan>(`/admin/plans/${id(planId)}`, { method: 'PUT', body: input }),
    disablePlan: (planId) => authRequest<void>(`/admin/plans/${id(planId)}`, { method: 'DELETE' }),

    categories: () => authRequest<AdminCategory[]>('/admin/categories'),
    createCategory: (code) => authRequest<AdminCategory>('/admin/categories', { method: 'POST', body: { code } }),
    updateCategory: (categoryId, code) =>
      authRequest<AdminCategory>(`/admin/categories/${id(categoryId)}`, { method: 'PATCH', body: { code } }),
    deactivateCategory: (categoryId) => authRequest<void>(`/admin/categories/${id(categoryId)}`, { method: 'DELETE' }),

    manufacturers: () => authRequest<AdminManufacturer[]>('/admin/manufacturers'),
    createManufacturer: (name) => authRequest<AdminManufacturer>('/admin/manufacturers', { method: 'POST', body: { name } }),
    updateManufacturer: (manufacturerId, change) =>
      authRequest<AdminManufacturer>(`/admin/manufacturers/${id(manufacturerId)}`, { method: 'PATCH', body: change }),
    deactivateManufacturer: (manufacturerId) => authRequest<void>(`/admin/manufacturers/${id(manufacturerId)}`, { method: 'DELETE' }),
  }
}
