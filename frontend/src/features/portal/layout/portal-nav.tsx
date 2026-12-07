import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { SectionNav } from '@/components/common/section-nav'
import { Skeleton } from '@/components/ui/skeleton'
import { getDashboardService } from '../api/dashboard-service'
import { getStoreBookingsService } from '../api/store-bookings-service'
import { usePortal } from '../context'
import { usePortalQuestionPending } from '../lib/questions'
import { usePortalReviewSummary } from '../lib/reviews'
import { usePortalBusinessType, useStoreQuery } from '../hooks'
import { preloadPortalSection, preloadPortalSectionIntent } from '../lib/preload'
import { canOpenSection, DEFAULT_COLLAPSED_GROUPS, groupsFor, sectionOf } from '../lib/sections'

const COLLAPSED_KEY = 'autopartco:portal-nav-collapsed'

/**
 * Los contadores del menú (4 consultas independientes, en paralelo y sin bloquear nada) esperan un momento tras
 * montar el menú: así no compiten en el servidor con los datos de la pantalla que se está abriendo. El de pedidos
 * comparte consulta con «Inicio», así que allí no suma petición.
 */
const COUNTS_DELAY_MS = 1200

function useCountsReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), COUNTS_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return ready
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

/**
 * Enlaces del portal sobre grafito (§7.3, §7.5), agrupados por tarea, con el componente común `SectionNav`.
 * «Mi almacén» se puede plegar; la elección se recuerda y el grupo de la sección abierta se muestra siempre abierto.
 */
export function PortalNav({ onNavigate }: { onNavigate?: () => void }) {
  const { storeId, can, permissionsReady, branchId, branchReady } = usePortal()
  const businessType = usePortalBusinessType()
  const { pathname } = useLocation()
  const countsReady = useCountsReady()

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

  const groups = groupsFor(businessType).map((group) => ({ ...group, items: group.items.filter((item) => canOpenSection(can, item)) }))
  return (
    <SectionNav
      label="Portal del almacén"
      groups={groups}
      hrefOf={(item) => `/portal/${encodeURIComponent(storeId)}/${item.to}`}
      activeTo={sectionOf(pathname)}
      storageKey={COLLAPSED_KEY}
      defaultCollapsed={DEFAULT_COLLAPSED_GROUPS}
      onNavigate={onNavigate}
      renderCount={(item) => (countsReady ? <ItemCount to={item.to} /> : null)}
      onItemIntent={(item) => (branchReady ? preloadPortalSectionIntent(storeId, item.to, branchId) : preloadPortalSection(item.to))}
    />
  )
}
