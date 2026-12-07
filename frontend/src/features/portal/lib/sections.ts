import type { ComponentType } from 'react'
import {
  BellIcon,
  BrainCircuitIcon,
  Building2Icon,
  ClipboardListIcon,
  CreditCardIcon,
  LayoutDashboardIcon,
  LineChartIcon,
  MegaphoneIcon,
  MessageCircleQuestionIcon,
  MapPinIcon,
  PackageIcon,
  CalendarCheckIcon,
  SettingsIcon,
  StarIcon,
  TagIcon,
  UsersIcon,
  WarehouseIcon,
  WrenchIcon,
  type LucideProps,
} from 'lucide-react'
import type { StorePermission } from '../api/types'

/** Secciones del portal (segmento de ruta tras `/portal/:storeId/`). */
export const PORTAL_SECTIONS = ['inicio', 'ventas', 'productos', 'inventario', 'inteligencia', 'pedidos', 'promociones', 'publicidad', 'alertas', 'resenas', 'preguntas', 'servicios', 'citas', 'sucursales', 'equipo', 'tienda', 'configuracion', 'plan'] as const

/** Sección actual a partir de la URL, para conservarla al cambiar de tienda. */
export function sectionOf(pathname: string): string {
  const section = pathname.split('/').filter(Boolean)[2]
  return PORTAL_SECTIONS.find((candidate) => candidate === section) ?? 'inicio'
}

export interface PortalSection {
  /** Segmento de la URL bajo `/portal/:storeId/`. */
  to: string
  label: string
  icon: ComponentType<LucideProps>
  /** Permiso (o permisos: basta uno) que da acceso a la sección. El servidor sigue decidiendo cada petición. */
  permission: StorePermission | readonly StorePermission[]
  /** Coincide también con las rutas hijas (p. ej. `productos/:id`). */
  end?: boolean
  /** Palabras extra para la búsqueda de la paleta de comandos. */
  keywords?: string
}

export interface PortalSectionGroup {
  label: string
  items: PortalSection[]
  /** El grupo se puede plegar en el menú (solo «Mi almacén»). */
  collapsible?: boolean
}

const S = {
  inicio: { to: 'inicio', label: 'Inicio', icon: LayoutDashboardIcon, permission: 'STORE_READ', end: true, keywords: 'resumen dashboard' },
  pedidos: { to: 'pedidos', label: 'Pedidos', icon: ClipboardListIcon, permission: 'ORDER_READ', keywords: 'ventas envios' },
  citas: { to: 'citas', label: 'Citas', icon: CalendarCheckIcon, permission: 'BOOKING_READ', keywords: 'agenda reservas servicios confirmar proponer' },
  productos: { to: 'productos', label: 'Productos', icon: PackageIcon, permission: 'PRODUCT_READ', keywords: 'catalogo repuestos' },
  servicios: { to: 'servicios', label: 'Servicios', icon: WrenchIcon, permission: 'STORE_READ', keywords: 'taller agenda franja imagen sucursales' },
  inventario: { to: 'inventario', label: 'Inventario', icon: WarehouseIcon, permission: 'PRODUCT_READ', keywords: 'stock existencias' },
  resenas: { to: 'resenas', label: 'Reseñas', icon: StarIcon, permission: 'STORE_READ', keywords: 'opiniones calificaciones estrellas responder comentarios clientes' },
  preguntas: { to: 'preguntas', label: 'Preguntas', icon: MessageCircleQuestionIcon, permission: 'STORE_READ', keywords: 'dudas consultas compradores responder producto' },
  ventas: { to: 'ventas', label: 'Ventas', icon: LineChartIcon, permission: 'ORDER_READ', keywords: 'ingresos analitica metricas' },
  inteligencia: { to: 'inteligencia', label: 'Inteligencia', icon: BrainCircuitIcon, permission: 'ANALYTICS_READ', keywords: 'reportes clientes segmentos proyeccion abc analitica' },
  promociones: { to: 'promociones', label: 'Promociones', icon: TagIcon, permission: 'PROMOTION_READ', keywords: 'descuentos ofertas audiencia resultados' },
  publicidad: { to: 'publicidad', label: 'Publicidad', icon: MegaphoneIcon, permission: ['STORE_UPDATE', 'ANALYTICS_READ'], keywords: 'anuncios campanas patrocinado destacados' },
  tienda: { to: 'tienda', label: 'Tienda', icon: Building2Icon, permission: 'STORE_READ', keywords: 'perfil almacen' },
  sucursales: { to: 'sucursales', label: 'Sucursales', icon: MapPinIcon, permission: 'BRANCH_READ', keywords: 'sedes bodegas' },
  equipo: { to: 'equipo', label: 'Equipo', icon: UsersIcon, permission: 'COLLABORATOR_READ', keywords: 'empleados colaboradores' },
  configuracion: { to: 'configuracion', label: 'Configuración', icon: SettingsIcon, permission: 'STORE_UPDATE', keywords: 'whatsapp mensaje notificaciones correo citas' },
  plan: { to: 'plan', label: 'Plan y suscripción', icon: CreditCardIcon, permission: 'STORE_READ', keywords: 'pago facturacion' },
} satisfies Record<string, PortalSection>

/** «Alertas» no está en el menú (la abre la campana de la cabecera); la ruta y la paleta la siguen ofreciendo. */
export const ALERTS_SECTION: PortalSection = {
  to: 'alertas',
  label: 'Alertas',
  icon: BellIcon,
  permission: 'STORE_READ',
  keywords: 'avisos notificaciones agotado caida ventas preferencias',
}

/** Secciones del menú agrupadas por tarea (§7.5). El orden define la sección por defecto. */
export const PORTAL_SECTION_GROUPS: PortalSectionGroup[] = [
  { label: 'Hoy', items: [S.inicio, S.pedidos, S.citas] },
  { label: 'Catálogo', items: [S.productos, S.servicios, S.inventario] },
  { label: 'Clientes', items: [S.resenas, S.preguntas] },
  { label: 'Crecer', items: [S.ventas, S.inteligencia, S.promociones, S.publicidad] },
  { label: 'Mi almacén', collapsible: true, items: [S.tienda, S.sucursales, S.equipo, S.configuracion, S.plan] },
]

/**
 * Todas las secciones navegables: las del menú más las que se abren desde la cabecera («Alertas», en el
 * grupo «Avisos»). Lo usan la paleta de comandos y la etiqueta de sección de la barra de contexto.
 */
export const PORTAL_NAV_GROUPS: PortalSectionGroup[] = [...PORTAL_SECTION_GROUPS, { label: 'Avisos', items: [ALERTS_SECTION] }]

/** Grupos plegados mientras la persona no haya elegido otra cosa. */
export const DEFAULT_COLLAPSED_GROUPS: readonly string[] = PORTAL_SECTION_GROUPS.filter((group) => group.collapsible).map((group) => group.label)

/** Mueve la sección `to` a la posición `index` de su grupo; las demás conservan su orden. */
function moveWithinGroup(groups: PortalSectionGroup[], to: string, index: number): PortalSectionGroup[] {
  return groups.map((group) => {
    const item = group.items.find((candidate) => candidate.to === to)
    if (!item) return group
    const others = group.items.filter((candidate) => candidate !== item)
    return { ...group, items: [...others.slice(0, index), item, ...others.slice(index)] }
  })
}

/**
 * Grupos del menú según el tipo de negocio: un almacén de repuestos (`PARTS`) deja «Servicios» al final de
 * «Catálogo»; un taller (`SERVICES`) pone «Servicios» primero en «Catálogo» y «Citas» antes que «Pedidos».
 * Con `BOTH` o tipo desconocido se usa el orden base. Nada se esconde: la visibilidad la deciden los permisos.
 */
export function groupsFor(businessType: 'PARTS' | 'SERVICES' | 'BOTH' | undefined): PortalSectionGroup[] {
  if (businessType === 'PARTS') return moveWithinGroup(PORTAL_SECTION_GROUPS, 'servicios', Number.MAX_SAFE_INTEGER)
  if (businessType === 'SERVICES') return moveWithinGroup(moveWithinGroup(PORTAL_SECTION_GROUPS, 'servicios', 0), 'citas', 1)
  return PORTAL_SECTION_GROUPS
}

/** `true` si la cuenta tiene alguno de los permisos de la sección. */
export function canOpenSection(can: (permission: StorePermission) => boolean, section: Pick<PortalSection, 'permission'>): boolean {
  const required = section.permission
  return typeof required === 'string' ? can(required) : required.some((permission) => can(permission))
}

/** Grupo y sección (incluidas las que no están en el menú) por segmento de ruta. */
export function findSectionGroup(to: string): { group: PortalSectionGroup; item: PortalSection } | undefined {
  for (const group of PORTAL_NAV_GROUPS) {
    const item = group.items.find((candidate) => candidate.to === to)
    if (item) return { group, item }
  }
  return undefined
}

/** Sección del portal por su segmento de ruta. */
export function findSection(to: string): PortalSection | undefined {
  return findSectionGroup(to)?.item
}

/** Primera sección a la que la persona tiene acceso, o `undefined` si no tiene ninguna. */
export function firstAllowedSection(
  can: (permission: StorePermission) => boolean,
  storeId: string,
): string | undefined {
  const first = PORTAL_NAV_GROUPS.flatMap((group) => group.items).find((item) => canOpenSection(can, item))
  return first ? `/portal/${encodeURIComponent(storeId)}/${first.to}` : undefined
}
