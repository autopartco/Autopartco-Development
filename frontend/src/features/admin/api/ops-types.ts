import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Contratos de la consola ROOT (`/api/v1/admin/**`, solo `ROLE_ROOT`):
 * `PlanAdminController` y `CatalogAdminController` (las promociones van por `admin-promotion-service`).
 * La interfaz solo muestra; el servidor valida y autoriza cada petición.
 */

/** `core.billing.PlanResponse`. Los límites `null` significan ilimitado. */
export type AdminPlan = Schemas['PlanResponse']

/**
 * `core.billing.PlanRequest` (POST crea, PUT reemplaza). El formulario siempre envía todos los campos, por eso es
 * `AdminPlan` sin `id` (compatible con el esquema de la petición, que deja varios opcionales).
 */
export type PlanInput = Omit<AdminPlan, 'id'>

/** `core.catalog.CategoryResponse`. */
export type AdminCategory = Schemas['CategoryResponse']

/** `core.catalog.ManufacturerResponse`. `suggestedByStoreId` = lo propuso un almacén. */
export type AdminManufacturer = Schemas['ManufacturerResponse']

export interface AdminOpsService {
  readonly simulated: boolean
  plans(): Promise<AdminPlan[]>
  createPlan(input: PlanInput): Promise<AdminPlan>
  updatePlan(id: string, input: PlanInput): Promise<AdminPlan>
  /** `DELETE /admin/plans/{id}`: lo deshabilita (no lo borra). */
  disablePlan(id: string): Promise<void>

  categories(): Promise<AdminCategory[]>
  createCategory(code: string): Promise<AdminCategory>
  updateCategory(id: string, code: string): Promise<AdminCategory>
  deactivateCategory(id: string): Promise<void>

  manufacturers(): Promise<AdminManufacturer[]>
  createManufacturer(name: string): Promise<AdminManufacturer>
  updateManufacturer(id: string, change: { name?: string; approved?: true }): Promise<AdminManufacturer>
  deactivateManufacturer(id: string): Promise<void>
}
