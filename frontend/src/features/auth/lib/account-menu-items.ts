import {
  CalendarCheckIcon,
  FileClockIcon,
  GiftIcon,
  ReceiptTextIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  StarIcon,
  StoreIcon,
  UserRoundIcon,
  type LucideIcon,
} from 'lucide-react'

/**
 * Única definición de las opciones del menú de cuenta. La consumen `HeaderAccount` y
 * `MobileMenuAccount` (marketplace) y `PortalAccountMenu` (portal de almacenes y /admin), para que
 * los menús ofrezcan lo mismo según el tipo de cuenta.
 *
 * El tipo de cuenta sale del claim `roles` del token y SOLO decide qué se muestra:
 * cada pantalla y cada petición las autoriza el servidor. Solo se enlazan rutas que
 * existen en `app/router.tsx`. Máximo 7 enlaces más «Cerrar sesión» (§22.2), sin repetir lo que ya está en la
 * cabecera (carrito y campana de notificaciones) y con un icono distinto por destino (§22.1).
 */
export type AccountKind = 'store' | 'customer' | 'admin' | 'unknown'

/** Dónde se abre el menú: cambia el enlace de "ir al otro lado" (portal, marketplace o consola de administración). */
export type AccountMenuArea = 'marketplace' | 'portal' | 'admin'

export interface AccountMenuLink {
  key: string
  label: string
  to: string
  icon: LucideIcon
  /** Una línea en gris bajo la etiqueta, solo cuando el destino no es obvio por su nombre. */
  description?: string
}

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  store: 'Almacén',
  customer: 'Cliente',
  admin: 'Administrador',
  unknown: 'Cuenta',
}

export function accountKindOf(roles: readonly string[]): AccountKind {
  if (roles.includes('ROLE_STORE_MANAGER')) return 'store'
  if (roles.includes('ROLE_ADMIN') || roles.includes('ROLE_ROOT') || roles.includes('ROLE_STAFF')) return 'admin'
  if (roles.includes('ROLE_CUSTOMER')) return 'customer'
  return 'unknown'
}

interface MenuOptions {
  kind: AccountKind
  area: AccountMenuArea
  /** Almacén abierto en el portal: dentro de él no se ofrece «Ir a mi almacén» (ya están el selector y la barra lateral). */
  storeId?: string
  /** Nombre del almacén (o «N almacenes») que acompaña a «Ir a mi almacén». */
  storeName?: string
  /** Ruta de la solicitud de almacén en curso del cliente; sin ella no se muestra la opción. */
  sellerApplicationTo?: string
  /** Ruta para terminar la configuración de una solicitud aprobada (`CONFIGURATION_PENDING`); sin ella no se muestra. */
  sellerSetupTo?: string
  /** Cuenta ROOT o del equipo (STAFF): ofrece la consola de administración (`/admin`). El servidor sigue decidiendo. */
  root?: boolean
  /** Cliente con almacén activo (solicitud propia o colaborador invitado): ofrece el portal. */
  hasStore?: boolean
}

const MY_ACCOUNT: AccountMenuLink = { key: 'mi-cuenta', label: 'Mi cuenta', to: '/cuenta', icon: UserRoundIcon }
const MY_ORDERS: AccountMenuLink = { key: 'mis-pedidos', label: 'Mis pedidos', to: '/mis-pedidos', icon: ReceiptTextIcon }
const MY_BOOKINGS: AccountMenuLink = { key: 'mis-citas', label: 'Mis citas', to: '/mis-citas', icon: CalendarCheckIcon }
const TO_RATE: AccountMenuLink = { key: 'por-calificar', label: 'Por calificar', to: '/cuenta/calificar', icon: StarIcon }
/** Carrito y notificaciones no van aquí: ya están en la cabecera. */
const COMMON: AccountMenuLink[] = [MY_ACCOUNT, MY_ORDERS, MY_BOOKINGS, TO_RATE]
const MY_BENEFITS: AccountMenuLink = { key: 'mis-beneficios', label: 'Tus beneficios', to: '/mis-beneficios', icon: GiftIcon }
const MARKETPLACE: AccountMenuLink = { key: 'marketplace', label: 'Ir al marketplace', to: '/buscar', icon: ShoppingBagIcon }

/**
 * Grupos de enlaces (se separan con una línea). "Cerrar sesión" no va aquí: cada menú
 * lo añade al final porque su comportamiento depende del área.
 */
export function accountMenuGroups({
  kind,
  area,
  storeId,
  storeName,
  sellerApplicationTo,
  sellerSetupTo,
  root,
  hasStore,
}: MenuOptions): AccountMenuLink[][] {
  const groups: AccountMenuLink[][] = [COMMON]
  const away = area !== 'marketplace'
  const storeGroup = (): AccountMenuLink[] =>
    // Dentro de un almacén ya están el selector de la cabecera y la barra lateral.
    area === 'portal' && storeId
      ? []
      : [{ key: 'almacen', label: 'Ir a mi almacén', to: '/portal', icon: StoreIcon, description: storeName }]

  if (kind === 'store') {
    groups.push(storeGroup())
    if (away) groups.push([MARKETPLACE])
  } else if (kind === 'customer') {
    const seller: AccountMenuLink[] = hasStore ? storeGroup() : []
    if (sellerSetupTo) {
      seller.push({ key: 'configuracion-almacen', label: 'Terminar configuración', to: sellerSetupTo, icon: SettingsIcon })
    }
    if (sellerApplicationTo) {
      seller.push({ key: 'solicitud-almacen', label: 'Ver mi solicitud de almacén', to: sellerApplicationTo, icon: FileClockIcon })
    }
    if (seller.length > 0) groups.push(seller)
    groups.push(away ? [MARKETPLACE, MY_BENEFITS] : [MY_BENEFITS])
  } else {
    // Dentro de /admin la consola ya está abierta: no se ofrece.
    const links: AccountMenuLink[] = []
    if (root && area !== 'admin') links.push({ key: 'administracion', label: 'Administración', to: '/admin', icon: ShieldCheckIcon })
    if (away) links.push(MARKETPLACE)
    groups.push(links)
  }

  return groups.filter((group) => group.length > 0)
}

// ------------------------------------------------- último almacén abierto

const LAST_STORE_KEY = 'autopartco:portal-ultimo-almacen'

/** Último almacén abierto en el portal y los permisos que la cuenta tiene en él. */
export interface LastPortalStore {
  storeId: string
  permissions: string[]
}

/**
 * Recuerda el último almacén abierto en el portal (y sus permisos) como atajo de navegación (el id no
 * es secreto y el servidor vuelve a comprobar el acceso); se borra al cerrar sesión.
 */
export function rememberPortalStore(storeId: string, permissions: readonly string[]): void {
  try {
    window.sessionStorage.setItem(LAST_STORE_KEY, JSON.stringify({ storeId, permissions }))
  } catch {
    // Sin almacenamiento: el menú solo ofrece "Ir a mi almacén".
  }
}

export function lastPortalStore(): LastPortalStore | undefined {
  try {
    const raw = window.sessionStorage.getItem(LAST_STORE_KEY)
    if (!raw) return undefined
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return undefined
    const { storeId, permissions } = value as Partial<LastPortalStore>
    if (typeof storeId !== 'string' || !Array.isArray(permissions)) return undefined
    return { storeId, permissions: permissions.filter((item): item is string => typeof item === 'string') }
  } catch {
    // Valor antiguo (solo el id) o almacenamiento bloqueado: sin atajos.
    return undefined
  }
}

export function forgetPortalStore(): void {
  try {
    window.sessionStorage.removeItem(LAST_STORE_KEY)
  } catch {
    // Nada que limpiar.
  }
}
