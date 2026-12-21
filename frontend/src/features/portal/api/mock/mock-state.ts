import { ApiError, simulateLatency } from '@/lib/api'
import { getSession } from '@/features/auth/session-store'
import type {
  MyStore,
  StorePermission,
  Subscription,
  SubscriptionStatus,
  UsageItem,
  StaffRole,
} from '../types'
import { MOCK_STAFF_ROLES } from './mock-staff-service'
import { MOCK_OPTIONS, MOCK_PLANS, MOCK_VEHICLES, mockRuleFor } from './mock-catalog'
import type { MockVehicleMake } from './mock-catalog'
import { buildStoreA, buildStoreB, buildStoreC } from './mock-store-builders'
import { STORE_A, STORE_B, STORE_C } from './mock-store-seeds'
import type { MockStore } from './mock-store-seeds'
import { DAY, isoFromNow, time } from './mock-time'

export { MOCK_OPTIONS, MOCK_PLANS, MOCK_VEHICLES, mockRuleFor, STORE_A, STORE_B, STORE_C, isoFromNow }
export type { MockVehicleMake, MockStore }

/**
 * Base de datos en memoria de los servicios simulados del portal. Imita las reglas del
 * servidor (permisos, cupos, vencimiento, transiciones) para poder probar todos los estados
 * sin backend. No guarda nada fuera de la pestaña.
 *
 * Cómo probar:
 * - Cuenta por defecto: 3 tiendas (prueba con cupo casi lleno, suscripción vencida y en revisión).
 * - Correo que empieza por `sinalmacen`: ninguna tienda (estado vacío de `/portal`).
 * - Correo que empieza por `uno`: una sola tienda (redirige directo).
 * - `?simulateError=1` en la URL: toda petición falla con 503; `?simulateError=403`: 403.
 * - Un `storeId` desconocido en la URL responde 403 "no tienes acceso".
 * - En el diálogo de pago, marca "Simular rechazo" para ver el camino 402 `PAYMENT_REJECTED`.
 */

const stores = new Map<string, MockStore>([
  [STORE_A, buildStoreA()],
  [STORE_B, buildStoreB()],
  [STORE_C, buildStoreC()],
])

// ------------------------------------------------------------ reglas de servidor

export function forbidden(message = 'No tienes acceso a este almacén.'): ApiError {
  return new ApiError(message, { status: 403, code: 'FORBIDDEN' })
}

/** Latencia y fallos simulados. Úsala al inicio de cada método. */
export async function simulateNetwork(ms = 450): Promise<void> {
  await simulateLatency(ms)
  const flag = new URLSearchParams(window.location.search).get('simulateError')
  if (flag === '403') throw forbidden()
  if (flag !== null) throw new ApiError('Error simulado: el servidor no respondió.', { status: 503, code: 'SERVICE_UNAVAILABLE' })
}

/** Tienda por id; un id desconocido o sin sesión se comporta como el servidor (403). */
/** Roles predefinidos del backend (`StaffRoles`), para simular colaboradores con permisos reales. */
/** Roles de colaborador simulados: los permisos salen de `MOCK_STAFF_ROLES` (copia de `StaffRoles.DEFINITIONS`). */
type MockRoleCode = 'SALES' | 'INVENTORY' | 'SUPPORT' | 'MARKETING' | 'WORKSHOP'

function mockRole(code: MockRoleCode): { name: string; permissions: StorePermission[] } {
  const role = MOCK_STAFF_ROLES.find((candidate) => candidate.code === code) as StaffRole
  return { name: role.name, permissions: role.permissionCodes as StorePermission[] }
}

/**
 * Rol de la sesión en un almacén cuando el correo simula un colaborador (sin rol: los permisos del almacén):
 * - `colaborador...`: Ventas y pedidos en el almacén A, Inventario y productos en el B.
 * - `equipo...`: Ventas y pedidos en los dos (el menú de cuenta muestra el rol una sola vez).
 * - `atencion...`, `marketing...`, `taller...`: Atención al cliente, Marketing y promociones, y Taller y servicios.
 */
function sessionRole(storeId: string): { name: string; permissions: StorePermission[] } | undefined {
  const email = getSession()?.user.email ?? ''
  if (email.startsWith('colaborador')) return mockRole(storeId === STORE_A ? 'SALES' : 'INVENTORY')
  if (email.startsWith('equipo')) return mockRole('SALES')
  if (email.startsWith('atencion')) return mockRole('SUPPORT')
  if (email.startsWith('marketing')) return mockRole('MARKETING')
  if (email.startsWith('taller')) return mockRole('WORKSHOP')
  return undefined
}

/** Permisos de la sesión en el almacén. */
export function permissionsOf(store: MockStore): StorePermission[] {
  return sessionRole(store.summary.storeId)?.permissions ?? store.permissions
}

export function getStore(storeId: string): MockStore {
  if (!getSession()) throw new ApiError('Debes iniciar sesión.', { status: 401, code: 'UNAUTHORIZED' })
  const store = stores.get(storeId)
  if (!store) throw forbidden()
  return store
}

export function requirePermission(store: MockStore, code: StorePermission): void {
  if (!permissionsOf(store).includes(code)) {
    throw forbidden('Tu rol no tiene permiso para hacer esta acción.')
  }
}

export function requireOwner(store: MockStore): void {
  if (!store.summary.isOwner) throw forbidden('Solo el propietario del almacén puede hacer esto.')
}

/** Cuentas que ve cada tipo de correo (ver la descripción de este archivo). */
export function storesForSession(): MockStore[] {
  const email = getSession()?.user.email ?? ''
  // `cliente...` y `admin...` simulan cuentas sin rol de almacén (ver mock-auth-service).
  if (email.startsWith('sinalmacen') || email.startsWith('cliente') || email.startsWith('admin')) return []
  if (email.startsWith('uno')) return [stores.get(STORE_A) as MockStore]
  // `colaborador...` y `equipo...`: clientes invitados a dos almacenes (ver `sessionRole`).
  if (email.startsWith('colaborador') || email.startsWith('equipo')) return [stores.get(STORE_B) as MockStore, stores.get(STORE_A) as MockStore]
  return [...stores.values()]
}

export function statusOf(store: MockStore): SubscriptionStatus {
  if (store.summary.applicationStatus !== 'ACTIVE') return 'PENDING_SETUP'
  const now = Date.now()
  if (store.paidThrough && time(store.paidThrough) > now) return 'ACTIVE'
  if (store.trialEndsAt && time(store.trialEndsAt) > now) return 'TRIALING'
  return 'EXPIRED'
}

export function validThrough(store: MockStore): string | null {
  const status = statusOf(store)
  if (status === 'ACTIVE') return store.paidThrough
  return store.trialEndsAt
}

export function usageOf(store: MockStore): Record<'branches' | 'products' | 'users', UsageItem> {
  const productIds = new Set(store.products.map((row) => row.id))
  const pendingInvites = store.invitations.filter((invitation) => !invitation.expired).length
  return {
    branches: { used: store.branches.filter((row) => row.state === 'ACTIVE').length, limit: store.plan.maxBranches },
    products: { used: productIds.size, limit: store.plan.maxProducts },
    users: { used: store.members.filter((member) => member.status === 'ACTIVE').length + pendingInvites, limit: store.plan.maxUsers },
  }
}

export function subscriptionOf(store: MockStore): Subscription {
  const status = statusOf(store)
  const valid = validThrough(store)
  const daysRemaining = valid ? Math.max(0, Math.ceil((time(valid) - Date.now()) / DAY)) : null
  return {
    storeId: store.summary.storeId,
    status,
    plan: store.plan,
    selectedPlan: store.selectedPlan,
    trialStartsAt: store.trialStartsAt,
    trialEndsAt: store.trialEndsAt,
    paidThrough: store.paidThrough,
    validThrough: valid,
    daysRemaining,
    usage: usageOf(store),
    capabilities: store.plan.capabilities,
    paymentMode: 'SIMULATED',
    canManage: store.summary.isOwner,
    planChangeAllowed: status !== 'ACTIVE',
  }
}

export function summaryOf(store: MockStore): MyStore {
  const subscription = subscriptionOf(store)
  const role = sessionRole(store.summary.storeId)
  return {
    ...store.summary,
    ...(role ? { isOwner: false, roleNames: [role.name] } : {}),
    subscription: store.summary.applicationStatus === 'PENDING_REVIEW' || store.summary.applicationStatus === 'REJECTED'
      ? null
      : {
          status: subscription.status,
          planCode: subscription.plan.code,
          planName: subscription.plan.name,
          validThrough: subscription.validThrough,
        },
  }
}

/** 409 `SELLER_SUBSCRIPTION_EXPIRED` (crear, publicar, invitar y agregar sucursales). */
export function requireActiveSubscription(store: MockStore): void {
  if (statusOf(store) === 'EXPIRED') {
    throw new ApiError('Tu suscripción venció. Renueva tu plan para crear o publicar.', {
      status: 409,
      code: 'SELLER_SUBSCRIPTION_EXPIRED',
      details: { expiredAt: store.trialEndsAt ?? store.paidThrough },
    })
  }
}

/** 409 `SELLER_PLAN_LIMIT_REACHED` con `details` como el servidor (plan §4.2). */
export function requireCapacity(store: MockStore, capacity: 'PRODUCTS' | 'BRANCHES' | 'USERS', requested = 1): void {
  const usage = usageOf(store)
  const item = usage[capacity === 'PRODUCTS' ? 'products' : capacity === 'BRANCHES' ? 'branches' : 'users']
  if (item.limit !== null && item.used + requested > item.limit) {
    throw new ApiError('Llegaste al límite de tu plan para esta función.', {
      status: 409,
      code: 'SELLER_PLAN_LIMIT_REACHED',
      details: { capacity, limit: item.limit, used: item.used, requested, planCode: store.plan.code },
    })
  }
}

export function requireCapability(store: MockStore, capability: string): void {
  if (!store.plan.capabilities.includes(capability)) {
    throw new ApiError('Tu plan no incluye esta función.', {
      status: 409,
      code: 'SELLER_PLAN_FEATURE_UNAVAILABLE',
      details: { capability, planCode: store.plan.code },
    })
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}
