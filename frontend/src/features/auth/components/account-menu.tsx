import { Fragment, useId, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ChevronDownIcon, CircleUserRoundIcon, LogOutIcon, UserRoundIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { NotificationsMenu } from '@/features/notifications/notifications-menu'
import { SELLER_SETUP_PATH, useAccountStoreRoles, useMyStores, useSellerCta } from '@/features/seller/hooks'
import type { Session } from '../api/types'
import { useSession, useSignOut } from '../hooks'
import {
  ACCOUNT_KIND_LABEL,
  accountKindOf,
  accountMenuGroups,
  lastPortalStore,
  type AccountMenuArea,
} from '../lib/account-menu-items'

const ON_DARK = 'text-white hover:bg-sidebar-accent hover:text-white'

function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name
}

export interface AccountMenuContext {
  /** Dónde está el menú (cambia «Ir al marketplace» y oculta «Administración» dentro de `/admin`). */
  area?: AccountMenuArea
  /** Almacén abierto en el portal: dentro de él no se ofrece «Ir a mi almacén». */
  storeId?: string
  /** Campana de notificaciones de la cuenta (por defecto sí); el portal usa su propio centro de avisos. */
  bell?: boolean
}

/** Opciones compactas con ratón (36 px); en pantallas táctiles conservan 44 px (§ controles táctiles). */
const COMPACT_ITEM = 'min-h-9 py-1 pointer-coarse:min-h-11'

/** Opciones del menú según el tipo de cuenta; «Ir a mi almacén» lleva el nombre del almacén como descripción. */
function useAccountGroups(session: Session | undefined, { area = 'marketplace', storeId }: AccountMenuContext) {
  const seller = useSellerCta()
  const stores = useMyStores()
  if (!session) return []
  const active = (stores.data ?? []).filter((store) => store.applicationStatus === 'ACTIVE')
  const last = lastPortalStore()
  const known = active.find((store) => store.storeId === (storeId ?? last?.storeId))
  const storeName = known?.businessName ?? (active.length === 1 ? active[0]?.businessName : active.length > 1 ? `${active.length} almacenes` : undefined)
  return accountMenuGroups({
    sellerApplicationTo: seller.state === 'review' ? seller.to : undefined,
    sellerSetupTo: seller.application?.status === 'CONFIGURATION_PENDING' ? SELLER_SETUP_PATH : undefined,
    root: session.roles.includes('ROLE_ROOT') || session.roles.includes('ROLE_STAFF'),
    hasStore: seller.state === 'manage',
    kind: accountKindOf(session.roles),
    area,
    storeId,
    storeName,
  })
}

/** Cierre de sesión. Fuera del marketplace primero se sale: así la guarda no manda a login con un destino que ya no aplica. */
function useLeaveAndSignOut(area: AccountMenuArea) {
  const { signOut, pending } = useSignOut()
  const navigate = useNavigate()
  const leave = async () => {
    if (area !== 'marketplace') navigate('/', { replace: true })
    await signOut()
  }
  return { leave, pending }
}

/** Nombre, correo y tipo de cuenta (Cliente, Almacén…), común a la cabecera y al menú móvil. */
function AccountIdentity({ session, storeRoles = [] }: { session: Session; storeRoles?: string[] }) {
  const kind = accountKindOf(session.roles)
  return (
    <div className="min-w-0">
      <p className="truncate font-semibold text-ap-ink">{session.user.name}</p>
      <p className="truncate text-sm text-ap-muted">{session.user.email}</p>
      {storeRoles.length > 0 ? (
        // Roles en almacenes, sin repetir ni nombrar el almacén: dato secundario, en tono tenue.
        <p className="mt-0.5 text-xs leading-snug text-ap-muted">
          <span className="sr-only">Tus roles en almacenes: </span>
          {storeRoles.join(' · ')}
        </p>
      ) : null}
      <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex h-5 items-center rounded-sm border border-ap-line bg-ap-paper px-1.5 font-mono text-xs font-medium uppercase tracking-[0.04em] text-ap-ink">
          <span className="sr-only">Tipo de cuenta: </span>
          {ACCOUNT_KIND_LABEL[kind]}
        </span>
        {session.simulated ? <span className="ap-index">Sesión simulada</span> : null}
      </p>
    </div>
  )
}

/**
 * Cuenta en una cabecera carbón (marketplace y portal). Sin sesión: "Ingresar" (icono en móvil) y
 * "Crear cuenta" en escritorio ancho. Con sesión: menú con nombre, tipo de cuenta, las opciones
 * de `account-menu-items.ts` y "Cerrar sesión". Solo cambia lo que se muestra: la autorización
 * la aplica el servidor.
 */
export function HeaderAccount({ className, bell = true, ...context }: { className?: string } & AccountMenuContext) {
  const session = useSession()
  const area = context.area ?? 'marketplace'
  const { leave, pending } = useLeaveAndSignOut(area)
  const groups = useAccountGroups(session, context)
  const storeRoles = useAccountStoreRoles()

  if (!session) {
    return (
      <div className={cn('flex items-center gap-1', className)}>
        <Button
          variant="outline"
          className="h-11 gap-1.5 border-white/40 bg-transparent px-3 text-white hover:border-white hover:bg-sidebar-accent hover:text-white"
          nativeButton={false}
          render={<Link to="/ingresar" aria-label="Ingresar" />}
        >
          <UserRoundIcon className="size-5 sm:hidden" aria-hidden />
          <span className="hidden sm:inline">Ingresar</span>
        </Button>
        <Button
          variant="outline"
          className="hidden h-11 border-white/40 bg-transparent px-3 text-white hover:border-white hover:bg-sidebar-accent hover:text-white 2xl:inline-flex"
          nativeButton={false}
          render={<Link to="/registro" />}
        >
          Crear cuenta
        </Button>
      </div>
    )
  }

  return (
    <>
    {bell ? <NotificationsMenu /> : null}
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Cuenta de ${session.user.name}`}
        className={cn(
          'group/account inline-flex h-11 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors data-popup-open:bg-sidebar-accent',
          ON_DARK,
          className,
        )}
      >
        <CircleUserRoundIcon className="size-5" aria-hidden />
        <span className="hidden max-w-[8rem] truncate sm:inline">{firstName(session.user.name)}</span>
        <ChevronDownIcon
          className="hidden size-4 text-ap-on-dark-muted transition-transform duration-200 ease-out-snap group-data-popup-open/account:rotate-180 sm:block"
          aria-hidden
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-72 max-w-[calc(100vw-1.5rem)]">
        <div className="px-3 py-2">
          <AccountIdentity session={session} storeRoles={storeRoles} />
        </div>
        {groups.map((group) => (
          <Fragment key={group[0]?.key}>
            <DropdownMenuSeparator />
            {group.map((item) => (
              <DropdownMenuItem key={item.key} className={item.description ? 'min-h-11 py-1' : COMPACT_ITEM} render={<Link to={item.to} />}>
                <item.icon aria-hidden />
                {item.description ? (
                  <span className="flex min-w-0 flex-col">
                    {item.label}
                    <span className="truncate text-xs font-normal text-ap-muted">{item.description}</span>
                  </span>
                ) : (
                  item.label
                )}
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className={COMPACT_ITEM} disabled={pending} onClick={() => void leave()}>
          <LogOutIcon aria-hidden />
          {pending ? 'Cerrando sesión…' : 'Cerrar sesión'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  )
}

/** Bloque de cuenta del menú móvil del marketplace (panel claro): mismas opciones que la cabecera. */
export function MobileMenuAccount({ onNavigate }: { onNavigate: () => void }) {
  const session = useSession()
  const { leave, pending } = useLeaveAndSignOut('marketplace')
  const groups = useAccountGroups(session, { area: 'marketplace' })
  const storeRoles = useAccountStoreRoles()
  // La cuenta va plegada: en el menú móvil lo principal es navegar por las secciones públicas.
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()
  if (session) {
    const links = groups.flat()
    return (
      <div className="flex flex-col gap-3">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((value) => !value)}
          className="-mx-3 flex min-h-12 items-center gap-3 rounded-md px-3 text-left transition-colors hover:bg-ap-paper"
        >
          <CircleUserRoundIcon className="size-5 shrink-0 text-ap-muted" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-ap-ink">{session.user.name}</span>
            <span className="block truncate text-sm text-ap-muted">{session.user.email}</span>
          </span>
          <ChevronDownIcon className={cn('size-4 shrink-0 text-ap-muted transition-transform duration-200', expanded && 'rotate-180')} aria-hidden />
        </button>
        <div id={panelId} hidden={!expanded} className="flex flex-col gap-3">
        <AccountIdentity session={session} storeRoles={storeRoles} />
        {links.length > 0 ? (
          <ul className="-mx-3 flex flex-col gap-1">
            {links.map((item) => (
              <li key={item.key}>
                <Link
                  to={item.to}
                  onClick={onNavigate}
                  className="flex min-h-12 items-center gap-3 rounded-md px-3 text-base font-medium text-ap-ink transition-colors hover:bg-ap-paper"
                >
                  <item.icon className="size-5 shrink-0 text-ap-muted" aria-hidden />
                  <span className="min-w-0">
                    {item.label}
                    {item.description ? <span className="block truncate text-sm font-normal text-ap-muted">{item.description}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <Button
          variant="outline"
          className="h-11 justify-start gap-2"
          loading={pending}
          loadingText="Cerrando sesión…"
          onClick={async () => {
            await leave()
            onNavigate()
          }}
        >
          <LogOutIcon aria-hidden />
          Cerrar sesión
        </Button>
        </div>
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button nativeButton={false} render={<Link to="/ingresar" onClick={onNavigate} />}>
        Ingresar
      </Button>
      <Button variant="outline" nativeButton={false} render={<Link to="/registro" onClick={onNavigate} />}>
        Crear cuenta
      </Button>
    </div>
  )
}
