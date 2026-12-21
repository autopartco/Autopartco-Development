import { useEffect, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { BellIcon, BellOffIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { NOTIFICATIONS_KEY, refreshNotifications, useUnreadNotifications } from '@/features/notifications/lib'
import { NotificationsPanel } from '@/features/notifications/notifications-panel'
import { invalidateAsync, useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'
import { getAlertService } from '../api/alert-service'
import { AlertCard } from '../components/alert-card'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { QueryBoundary } from '../components/query-boundary'
import { usePortal } from '../context'
import { useAlertActions } from '../lib/use-alert-actions'
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/common/segmented'

/** Cada cuánto se vuelven a pedir los contadores mientras la pestaña está visible. */
const REFRESH_MS = 3 * 60_000

type Tab = 'alerts' | 'notifications'

function AlertsPanel({ onNavigate }: { onNavigate: () => void }) {
  const { storeId } = usePortal()
  const alerts = useAsync(`portal:${storeId}:alerts:list:open`, async () => (await getAlertService()).list(storeId, 'open'))
  const actions = useAlertActions()
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
      <QueryBoundary result={alerts} what="las alertas" skeleton={<ListSkeleton rows={3} label="Cargando las alertas" />}>
        {(rows) =>
          rows.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-ap-line p-5">
              <BellOffIcon className="size-6 text-ap-muted" aria-hidden />
              <p className="font-semibold text-ap-ink">Todo en orden</p>
              <p className="text-sm text-ap-muted">No tienes alertas abiertas. Te avisaremos aquí cuando algo necesite tu atención.</p>
            </div>
          ) : (
            <ul className="divide-y divide-ap-line rounded-lg border border-ap-line">
              {rows.slice(0, 8).map((alert) => (
                <li key={alert.id}>
                  <AlertCard alert={alert} actions={actions} onNavigate={onNavigate} compact />
                </li>
              ))}
            </ul>
          )
        }
      </QueryBoundary>
      <Button variant="outline" className="h-11 px-4" nativeButton={false} render={<Link to={`/portal/${encodeURIComponent(storeId)}/alertas`} onClick={onNavigate} />}>
        Ver todas las alertas
      </Button>
    </div>
  )
}

function TabLabel({ label, count, critical }: { label: string; count: number; critical?: boolean }) {
  return (
    <>
      {label}
      {count > 0 ? (
        <span className={cn('rounded-sm px-1.5 text-xs leading-5 font-bold tabular-nums', critical ? 'bg-ap-red text-ap-white' : 'bg-ap-line text-ap-ink')}>
          <span aria-hidden>{count > 99 ? '99+' : count}</span>
          <span className="sr-only">{`, ${count} sin leer`}</span>
        </span>
      ) : null}
    </>
  )
}

/**
 * Único centro de avisos del portal: una campana con dos pestañas, «Alertas del almacén» (solo con `STORE_READ`) y
 * «Notificaciones» de la cuenta. El contador une ambos y es rojo si hay alertas críticas, sin abrir nada. Al cargar
 * la página solo se piden los contadores; las listas se piden al abrir el panel (§22.5). El servidor autoriza todo.
 */
export function NoticesCenter({ alerts: alertsAllowed }: { alerts: boolean }) {
  const { storeId } = usePortal()
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<Tab>()
  const summaryKey = `portal:${storeId}:alerts:summary`
  const summary = useAsync(`${summaryKey}:${alertsAllowed ? 'on' : 'off'}`, async () =>
    alertsAllowed ? (await getAlertService()).summary(storeId) : { unread: 0, critical: 0 },
  )
  const notifications = useUnreadNotifications()

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (alertsAllowed) invalidateAsync(summaryKey)
      invalidateAsync(`${NOTIFICATIONS_KEY}count:`)
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [alertsAllowed, summaryKey])

  const alertUnread = alertsAllowed ? (summary.data?.unread ?? 0) : 0
  const critical = alertsAllowed ? (summary.data?.critical ?? 0) : 0
  const total = alertUnread + notifications
  const tab: Tab = !alertsAllowed ? 'notifications' : (chosen ?? (alertUnread === 0 && notifications > 0 ? 'notifications' : 'alerts'))
  const label =
    total > 0
      ? `Avisos: ${total} sin leer${critical > 0 ? `, ${critical} alerta${critical === 1 ? '' : 's'} crítica${critical === 1 ? '' : 's'}` : ''}`
      : 'Avisos: sin novedades'

  const tabs: Tab[] = alertsAllowed ? ['alerts', 'notifications'] : ['notifications']
  const onTabKey = (event: KeyboardEvent<HTMLElement>) => {
    if (tabs.length < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    const next = tab === 'alerts' ? 'notifications' : 'alerts'
    setChosen(next)
    document.getElementById(`avisos-tab-${next}`)?.focus()
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) return
        // Al abrir se piden de nuevo contadores y listas; la pestaña vuelve a la que tenga novedades.
        setChosen(undefined)
        invalidateAsync(`portal:${storeId}:alerts`)
        refreshNotifications()
      }}
    >
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            className="relative size-11 shrink-0 text-ap-white hover:bg-sidebar-accent hover:text-ap-white aria-expanded:bg-sidebar-accent aria-expanded:text-ap-white"
            aria-label={label}
          />
        }
      >
        <BellIcon className="size-5" aria-hidden />
        {total > 0 ? (
          <span
            aria-hidden
            className={cn(
              'absolute top-1 right-1 grid min-w-5 place-items-center rounded-sm px-1 text-[0.7rem] leading-5 font-bold tabular-nums',
              critical > 0 ? 'bg-ap-red-on-dark text-ap-graphite' : 'bg-ap-white text-ap-graphite',
            )}
          >
            {total > 99 ? '99+' : total}
          </span>
        ) : null}
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
        <SheetHeader className="p-4 pr-16">
          <SheetTitle className="text-block-title">Avisos</SheetTitle>
          <SheetDescription>Lo que necesita tu atención.</SheetDescription>
        </SheetHeader>
        {tabs.length > 1 ? (
          <div role="tablist" aria-label="Tipo de aviso" onKeyDown={onTabKey} className={cn(SEGMENT_GROUP_CLASS, 'mx-4 mb-3')}>
            {tabs.map((id) => (
              <button
                key={id}
                id={`avisos-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-controls="avisos-panel"
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setChosen(id)}
                className={segmentClass(tab === id)}
              >
                {id === 'alerts' ? (
                  <TabLabel label="Alertas del almacén" count={alertUnread} critical={critical > 0} />
                ) : (
                  <TabLabel label="Notificaciones" count={notifications} />
                )}
              </button>
            ))}
          </div>
        ) : null}
        <div id="avisos-panel" role={tabs.length > 1 ? 'tabpanel' : undefined} aria-labelledby={tabs.length > 1 ? `avisos-tab-${tab}` : undefined} className="flex min-h-0 flex-1 flex-col">
          {tab === 'alerts' ? <AlertsPanel onNavigate={() => setOpen(false)} /> : <NotificationsPanel onNavigate={() => setOpen(false)} />}
        </div>
      </SheetContent>
    </Sheet>
  )
}
