import { Link } from 'react-router'
import { ArchiveIcon, BellOffIcon, CheckCheckIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/hooks'
import { useAsync } from '@/lib/use-async'
import { archiveReadNotifications, listNotifications, markAllNotificationsRead, markNotificationRead, type AppNotification } from './api'
import { NOTIFICATIONS_KEY, refreshNotifications, useUnreadNotifications } from './lib'
import { internalLink } from './link'
import { NotificationRow } from './notifications-menu'

/** Cuántas caben en el panel; el resto está en «Ver todas e historial». */
const PANEL_SIZE = 8

const ROW = 'flex w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-ap-paper focus-visible:bg-ap-paper'

function run(action: () => Promise<void>) {
  void action()
    .catch(() => undefined)
    .finally(refreshNotifications)
}

/**
 * Lista de notificaciones para un panel (el centro de avisos del portal). Se monta al abrir el panel, así que la
 * lista se pide entonces y no al cargar la página.
 */
export function NotificationsPanel({ onNavigate }: { onNavigate: () => void }) {
  const session = useSession()
  const owner = session?.user.email ?? 'none'
  const list = useAsync(`${NOTIFICATIONS_KEY}panel:${owner}`, async () => listNotifications('active', 1, PANEL_SIZE))
  const unread = useUnreadNotifications()

  const open = (notification: AppNotification) => {
    if (!notification.read) run(() => markNotificationRead(notification.id))
  }

  const page = list.data
  const items = page?.items ?? []
  const hasRead = items.some((item) => item.read)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
      {list.status === 'error' ? (
        <p role="alert" className="rounded-lg border border-ap-line p-4 text-sm text-ap-ink">
          No pudimos cargar tus notificaciones.{' '}
          <button type="button" onClick={list.retry} className="font-semibold underline underline-offset-4">
            Reintentar
          </button>
        </p>
      ) : !page ? (
        <p role="status" className="px-1 py-3 text-sm text-ap-muted">
          Cargando tus notificaciones…
        </p>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-ap-line p-5">
          <BellOffIcon className="size-6 text-ap-muted" aria-hidden />
          <p className="font-semibold text-ap-ink">Estás al día</p>
          <p className="text-sm text-ap-muted">Aquí te avisamos de tus pedidos, preguntas y respuestas.</p>
        </div>
      ) : (
        <ul className="flex flex-col rounded-lg border border-ap-line p-1">
          {items.map((notification) => {
            const to = internalLink(notification.link)
            return (
              <li key={notification.id}>
                {to ? (
                  <Link
                    to={to}
                    className={ROW}
                    onClick={() => {
                      open(notification)
                      onNavigate()
                    }}
                  >
                    <NotificationRow notification={notification} linked />
                  </Link>
                ) : (
                  <button type="button" className={`${ROW} cursor-default`} onClick={() => open(notification)}>
                    <NotificationRow notification={notification} linked={false} />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {unread > 0 ? (
          <Button variant="outline" className="h-11 gap-2 px-3" onClick={() => run(markAllNotificationsRead)}>
            <CheckCheckIcon aria-hidden />
            Marcar todo como leído
          </Button>
        ) : null}
        {hasRead ? (
          <Button variant="outline" className="h-11 gap-2 px-3" onClick={() => run(archiveReadNotifications)}>
            <ArchiveIcon aria-hidden />
            Limpiar leídas
          </Button>
        ) : null}
        <Button variant="outline" className="h-11 px-3" nativeButton={false} render={<Link to="/cuenta/notificaciones" onClick={onNavigate} />}>
          Ver todas e historial
        </Button>
      </div>
    </div>
  )
}
