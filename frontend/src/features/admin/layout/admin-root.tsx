import { Suspense, useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Link, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { ShieldAlertIcon } from 'lucide-react'
import { Logo } from '@/components/common/logo'
import { MobileNavSheet } from '@/components/common/mobile-nav-sheet'
import { SectionNav } from '@/components/common/section-nav'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { RequireSession } from '@/features/auth/components/require-session'
import { HeaderAccount } from '@/features/auth/components/account-menu'
import { useSession } from '@/features/auth/hooks'
import { ListSkeleton } from '@/features/portal/components/list-skeleton'
import { usePendingApplications } from '../hooks'
import { useAsync } from '@/lib/use-async'
import { getAdminConsoleService } from '../api/admin-console-service'
import { ADMIN_CACHE_PREFIX } from '../hooks'
import { useAdminAccess } from '../lib/access'
import { ADMIN_DEFAULT_COLLAPSED, ADMIN_SECTION_GROUPS, sectionOf, visibleSectionGroups } from '../lib/sections'
import {
  CommandPaletteButton,
  PaletteDialog,
  type PaletteConfig,
  type PaletteItem,
  type PaletteSource,
} from '@/features/portal/components/command-palette'
import { useCommandPalette } from '@/features/portal/lib/use-command-palette'

function AdminLoading() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-16">
      <ListSkeleton rows={4} label="Cargando administración" />
    </div>
  )
}

/** Logo real y etiqueta de la consola sobre grafito (cabecera y menú móvil), igual que el portal. */
function AdminBrand({ className }: { className?: string }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5 sm:gap-3', className)}>
      <Logo tone="dark" to="/admin" label="Autopartco, administración" />
      <span aria-hidden className="h-5 w-px shrink-0 bg-ap-line-on-dark" />
      <span className="ap-index truncate">
        <span className="sm:hidden">Admin</span>
        <span className="hidden sm:inline">Administración</span>
      </span>
    </div>
  )
}

const COLLAPSED_KEY = 'autopartco:admin-nav-collapsed'

/**
 * Menú de la consola sobre grafito (§7.5, §22.2), con el mismo `SectionNav` del portal: grupos por tarea y
 * «Configuración» plegable. «Solicitudes» muestra cuántas esperan revisión (dato del servidor, en texto). La
 * descripción de cada sección vive en la paleta de comandos (Ctrl K), no aquí.
 */
function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const access = useAdminAccess()
  const { pathname } = useLocation()
  const pending = usePendingApplications(access.can('PLATFORM_APPLICATIONS_REVIEW')).data?.length ?? 0
  return (
    <SectionNav
      dense
      label="Administración"
      groups={visibleSectionGroups(access.can)}
      hrefOf={(item) => `/admin/${item.to}`}
      activeTo={pathname.split('/')[2] ?? ''}
      storageKey={COLLAPSED_KEY}
      defaultCollapsed={ADMIN_DEFAULT_COLLAPSED}
      onNavigate={onNavigate}
      renderCount={(item) =>
        item.to === 'solicitudes' && pending > 0 ? (
          <span className="ap-ref ml-auto text-ap-white">
            <span className="sr-only">, por revisar: </span>
            {formatNumber(pending)}
          </span>
        ) : null
      }
    />
  )
}

function SidebarContent() {
  return (
    <div className="ap-surface-dark flex h-full min-h-0 flex-col gap-5 pt-4">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">
        <AdminNav />
      </div>
    </div>
  )
}

/** Menú móvil: el mismo panel del portal (`MobileNavSheet`) con la marca de la consola. */
function MobileMenu() {
  return (
    <MobileNavSheet title="Menú de administración" description="Secciones de la consola de administración" brand={<AdminBrand className="h-11 pr-14 pl-5" />}>
      {(close) => <AdminNav onNavigate={close} />}
    </MobileNavSheet>
  )
}

/** Paleta de comandos de `/admin`: salta a cualquier sección permitida y muestra su descripción. */
function useAdminPaletteSource(): PaletteSource {
  const access = useAdminAccess()
  const items: PaletteItem[] = visibleSectionGroups(access.can).flatMap((group) =>
    group.items.map((section) => ({
      id: `seccion-${section.to}`,
      group: 'Secciones',
      label: section.label,
      hint: section.description,
      to: section.to,
      icon: section.icon,
      search: `${section.label} ${group.label} ${section.description}`,
    })),
  )
  return { items, loading: false, failed: false }
}

const ADMIN_PALETTE: PaletteConfig = {
  useSource: useAdminPaletteSource,
  groupOrder: ['Secciones'],
  groupLimit: { Secciones: 20 },
  browseGroups: ['Secciones'],
  resolve: (to) => `/admin/${to}`,
  inputLabel: 'Buscar una sección de administración',
  placeholder: 'Busca una sección…',
  description: 'Escribe para buscar secciones de administración. Usa las flechas y Enter.',
  emptyHint: 'Prueba con otra palabra.',
}

/** Índice de la sección abierta (`PLATAFORMA / SOLICITUDES`): orienta sin repetir el título de la página. */
function SectionLabel() {
  const { pathname } = useLocation()
  const segment = pathname.split('/')[2] ?? ''
  const group = ADMIN_SECTION_GROUPS.find((candidate) => candidate.items.some((item) => item.to === segment))
  const item = group?.items.find((candidate) => candidate.to === segment)
  if (!group || !item) return null
  return (
    <p className="ap-index min-w-0 truncate">
      <span className="sr-only">Sección: </span>
      {group.label} / {item.label}
    </p>
  )
}

/** Mueve el foco al contenido al cambiar de pantalla, para lectores de pantalla y teclado. */
function useFocusMainOnNavigate(mainRef: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname, mainRef])
}

/** Sección sin permiso para esta cuenta del equipo (el servidor respondería 403 igualmente). */
function NoSectionAccess({ label }: { label: string }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-start gap-4 px-4 py-16">
      <div className="flex items-center gap-2 text-ap-ink">
        <ShieldAlertIcon className="size-5 text-ap-warning" aria-hidden />
        <h1 className="text-block-title">Tu rol no incluye {label}</h1>
      </div>
      <p className="text-ap-muted">Pídele a root que agregue este permiso a tu rol. Los cambios aplican la próxima vez que ingreses.</p>
    </div>
  )
}

/**
 * Bloquea en pantalla las secciones que el rol no incluye y lleva el índice (`/admin`, `/admin/resumen`) a la
 * primera sección permitida.
 */
function SectionGate() {
  const { pathname } = useLocation()
  const access = useAdminAccess()
  const segment = pathname.split('/')[2] ?? ''
  const section = sectionOf(segment)
  if (section && !access.can(section.access)) {
    const first = visibleSectionGroups(access.can)[0]?.items[0]
    if (segment === 'resumen' && first) return <Navigate to={`/admin/${first.to}`} replace />
    return <NoSectionAccess label={section.label.toLowerCase()} />
  }
  return <Outlet />
}

/** Rol que se muestra junto al correo: «Root» o el nombre del rol de plataforma (`GET /admin/me`). */
function RoleBadge() {
  const access = useAdminAccess()
  const me = useAsync(`${ADMIN_CACHE_PREFIX}me`, () => getAdminConsoleService().me())
  const label = access.root ? 'Root' : ((me.data && !me.data.root ? me.data.roleName : null) ?? 'Equipo')
  return <span className="ap-index shrink-0 rounded-sm border border-ap-line-strong px-1.5 py-0.5 text-ap-ink">{label}</span>
}

/** Quien no es ROOT ni del equipo ve esto: la interfaz solo oculta; el servidor responde 403 igualmente. */
function NoAccess() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col items-start gap-4 px-4 py-16">
      <div className="flex items-center gap-2 text-ap-danger">
        <ShieldAlertIcon className="size-5" aria-hidden />
        <h1 className="text-block-title">Esta sección es solo para administración</h1>
      </div>
      <p className="text-ap-muted">
        Tu cuenta no es de root ni del equipo de la plataforma. Si crees que es un error, ingresa con otra cuenta.
      </p>
      <Button className="h-11 px-5" nativeButton={false} render={<Link to="/" />}>
        Volver al marketplace
      </Button>
    </main>
  )
}

function AdminHeader({ start, tools }: { start?: ReactNode; tools?: ReactNode }) {
  return (
    <header className="ap-surface-dark sticky top-0 z-40 border-b border-ap-line-on-dark">
      <div className="flex h-14 items-center gap-1 px-3 sm:gap-2 sm:px-6 lg:px-5">
        {start}
        <AdminBrand className="flex-1" />
        {tools}
        <HeaderAccount area="admin" />
      </div>
    </header>
  )
}

function AdminShell({ email }: { email: string }) {
  const mainRef = useRef<HTMLElement>(null)
  useFocusMainOnNavigate(mainRef)
  const palette = useCommandPalette()
  return (
    <div className="flex min-h-svh flex-col bg-ap-white">
      <a
        href="#contenido"
        className="sr-only z-[60] rounded-md bg-ap-white px-4 py-2.5 font-semibold text-ap-ink shadow-overlay focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>
      <AdminHeader start={<MobileMenu />} tools={<CommandPaletteButton onClick={() => palette.setOpen(true)} />} />
      <PaletteDialog open={palette.open} onOpenChange={palette.setOpen} config={ADMIN_PALETTE} />
      <div className="flex-1 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="hidden bg-ap-graphite lg:block">
          <div className="sticky top-14 h-[calc(100svh-3.5rem)]">
            <SidebarContent />
          </div>
        </aside>
        <div className="flex min-w-0 flex-col">
          {/* Barra de contexto clara (§7.3): sección abierta y quién administra, con su rol. */}
          <div className="sticky top-14 z-30 flex min-h-14 items-center gap-3 border-b border-ap-line bg-ap-white px-4 py-1.5 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <SectionLabel />
            </div>
            <p className="flex min-w-0 items-center gap-2 text-sm">
              <span className="sr-only">Sesión de </span>
              <span className="truncate font-medium text-ap-ink">{email}</span>
              <RoleBadge />
            </p>
          </div>
          <main id="contenido" ref={mainRef} tabIndex={-1} className="w-full flex-1 outline-none">
            <Suspense fallback={<AdminLoading />}>
              <SectionGate />
            </Suspense>
          </main>
        </div>
      </div>
    </div>
  )
}

/**
 * Raíz de `/admin`: exige sesión, muestra la carcasa de la consola y (solo en pantalla) limita el contenido a ROOT y
 * al equipo de la plataforma, cada uno con sus secciones.
 */
export function AdminRoot() {
  const session = useSession()
  const isRoot = useAdminAccess().allowed
  return (
    <>
      <RequireSession fallback={<AdminLoading />}>
        {isRoot && session ? (
          <AdminShell email={session.user.email} />
        ) : (
          <>
            <AdminHeader />
            <NoAccess />
          </>
        )}
      </RequireSession>
      <Toaster position="bottom-right" closeButton />
      <ScrollRestoration />
    </>
  )
}
