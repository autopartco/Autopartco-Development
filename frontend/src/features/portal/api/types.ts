/**
 * Modelo del portal del almacén. Transcrito de los records del backend:
 * `storesuite/{store,subscription,dashboard,products,orders,branches,staff}` y
 * `core/{billing,catalog,order,organization}`; suscripción según plan §4.6
 * (`docs/architecture/2026-10-14-mvp-saas-vendedores-plan.md`). Las fechas son
 * `LocalDateTime` ISO sin zona (hora de Bogotá, ADR 0002). El cliente solo muestra
 * lo que el servidor devuelve: no decide permisos, precios, stock ni pagos.
 */

export * from './types/stores'
export * from './types/subscription'
export * from './types/dashboard'
export * from './types/products'
export * from './types/orders'
export * from './types/branches'
export * from './types/staff'
export * from './types/sales'
export * from './types/inventory'
