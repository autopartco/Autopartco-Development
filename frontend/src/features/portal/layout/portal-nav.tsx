import { useId, useState, type ComponentProps } from 'react'
import { NavLink, useLocation } from 'react-router'
import { ChevronDownIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { getDashboardService } from '../api/dashboard-service'
import { getStoreBookingsService } from '../api/store-bookings-service'
import { usePortal } from '../context'
import { usePortalQuestionPending } from '../lib/questions'
import { usePortalReviewSummary } from '../lib/reviews'
import { usePortalBusinessType, useStoreQuery } from '../hooks'
import { canOpenSection, DEFAULT_COLLAPSED_GROUPS, groupsFor, sectionOf, type PortalSection } from '../lib/sections'

const COLLAPSED_KEY = 'autopartco:portal-nav-collapsed'

/** Grupos plegados guardados; sin valor (o ilegible) se usan los de por defecto. */
function readCollapsed(): string[] {
  try {
    const raw = window.localStorage.getItem(COLLAPSED_KEY)
    if (raw === null) return [...DEFAULT_COLLAPSED_GROUPS]
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [...DEFAULT_COLLAPSED_GROUPS]
  } catch {
    return [...DEFAULT_COLLAPSED_GROUPS]
  }
}

function writeCollapsed(labels: string[]): void {
  try {
    window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify(labels))
  } catch {
    // Sin almacenamiento (modo privado o cuota llena): el menú funciona igual, solo no recuerda la elección.
  }
}

/** Contador de pendientes junto a un ítem; sin pendientes (o si falla la consulta) no se dibuja. */
function PendingBadge({ count, what }: { count: number; what: { one: string; many: string } }) {
  if (count <= 0) return null
  return (
    <span className="ml-auto inline-flex min-w-6 items-center justify-center rounded-full bg-ap-red-on-dark px-1.5 text-xs font-semibold text-ap-graphite tabular-nums">
      <span aria-hidden>{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{count === 1 ? `, 1 ${what.one}` : `, ${count} ${what.many}`}</span>
    </span>
  )
}

const UNANSWERED = { one: 'sin responder', many: 'sin responder' }

function UnansweredReviewsCount() {
  return <PendingBadge count={usePortalReviewSummary().data?.unanswered ?? 0} what={UNANSWERED} />
}

function UnansweredQuestionsCount() {
  return <PendingBadge count={usePortalQuestionPending().data ?? 0} what={UNANSWERED} />
}

/** Pedidos por confirmar: mismo resumen (y caché) que «Inicio», para la sucursal activa. */
function PendingOrdersCount() {
  const { branchId } = usePortal()
  const dashboard = useStoreQuery(`dashboard:${branchId ?? 'all'}`, async (id) => (await getDashboardService()).dashboard(id, branchId))
  return <PendingBadge count={dashboard.data?.sales.pendingOrders ?? 0} what={{ one: 'por confirmar', many: 'por confirmar' }} />
}

/** Solicitudes de cita pendientes: misma consulta (y caché) que la pantalla «Citas». */
function PendingBookingsCount() {
  const pending = useStoreQuery('bookings:pending', async (id) => (await getStoreBookingsService()).list(id, { status: 'REQUESTED', page: 1, size: 1 }))
  return <PendingBadge count={pending.data?.total ?? 0} what={{ one: 'solicitud pendiente', many: 'solicitudes pendientes' }} />
}

function ItemCount({ to }: { to: string }) {
  const { branchReady } = usePortal()
  switch (to) {
    case 'pedidos':
      return branchReady ? <PendingOrdersCount /> : null
    case 'citas':
      return <PendingBookingsCount />
    case 'resenas':
      return <UnansweredReviewsCount />
    case 'preguntas':
      return <UnansweredQuestionsCount />
    default:
      return null
  }
}

function NavItems({ items, storeId, onNavigate, ...props }: { items: PortalSection[]; storeId: string; onNavigate?: () => void } & ComponentProps<'ul'>) {
  return (
    <ul className="flex flex-col" {...props}>
      {items.map((item) => (
        <li key={item.to}>
          <NavLink
            to={`/portal/${encodeURIComponent(storeId)}/${item.to}`}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'relative flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-150 hover:bg-sidebar-accent hover:text-ap-white lg:min-h-10',
                'before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:bg-ap-red-on-dark before:opacity-0',
                isActive ? 'bg-sidebar-accent text-ap-white before:opacity-100' : 'text-ap-on-dark-muted',
              )
            }
          >
            <item.icon className="size-4 shrink-0" aria-hidden />
            {item.label}
            <ItemCount to={item.to} />
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

/**
 * Enlaces del portal sobre grafito (§7.3, §7.5), agrupados por tarea. El ítem activo lleva fondo tenue, texto
 * blanco y una línea de acento `ap-red-on-dark` (4.6:1 sobre grafito) a la izquierda, además de `aria-current="page"`.
 * «Mi almacén» se puede plegar; la elección se recuerda y el grupo de la sección abierta se muestra siempre abierto.
 */
export function PortalNav({ onNavigate }: { onNavigate?: () => void }) {
  const { storeId, can, permissionsReady } = usePortal()
  const businessType = usePortalBusinessType()
  const { pathname } = useLocation()
  const idPrefix = useId()
  const [collapsed, setCollapsed] = useState(readCollapsed)

  if (!permissionsReady) {
    return (
      <div className="flex flex-col gap-1.5 px-3" role="status">
        <span className="sr-only">Cargando menú…</span>
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} aria-hidden className="h-10 bg-ap-line-on-dark" />
        ))}
      </div>
    )
  }

  const groups = groupsFor(businessType)
  const section = sectionOf(pathname)
  const toggle = (label: string) => {
    const next = collapsed.includes(label) ? collapsed.filter((candidate) => candidate !== label) : [...collapsed, label]
    setCollapsed(next)
    writeCollapsed(next)
  }

  return (
    <nav aria-label="Portal del almacén" className="flex flex-col gap-5 px-3">
      {groups.map((group, index) => {
        const items = group.items.filter((item) => canOpenSection(can, item))
        if (items.length === 0) return null
        const headingId = `${idPrefix}-grupo-${index}`
        const listId = `${idPrefix}-lista-${index}`

        if (!group.collapsible) {
          return (
            <div key={group.label} className="flex flex-col gap-1">
              <p id={headingId} className="ap-index px-3 pb-1">
                {group.label}
              </p>
              <NavItems items={items} storeId={storeId} onNavigate={onNavigate} aria-labelledby={headingId} />
            </div>
          )
        }

        // La sección abierta nunca queda escondida: su grupo se muestra abierto aunque esté guardado como plegado.
        const containsActive = items.some((item) => item.to === section)
        const open = containsActive || !collapsed.includes(group.label)
        return (
          <div key={group.label} className="flex flex-col gap-1">
            <button
              type="button"
              id={headingId}
              aria-expanded={open}
              aria-controls={listId}
              disabled={containsActive}
              title={containsActive ? 'Se muestra abierto porque estás en una de sus secciones' : undefined}
              onClick={() => toggle(group.label)}
              className="ap-index flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left transition-colors duration-150 hover:bg-sidebar-accent hover:text-ap-white disabled:cursor-default disabled:hover:bg-transparent lg:min-h-9"
            >
              {group.label}
              <ChevronDownIcon className={cn('size-4 shrink-0 transition-transform duration-150', open ? 'rotate-180' : '')} aria-hidden />
            </button>
            <NavItems items={items} storeId={storeId} onNavigate={onNavigate} id={listId} aria-labelledby={headingId} hidden={!open} />
          </div>
        )
      })}
    </nav>
  )
}
