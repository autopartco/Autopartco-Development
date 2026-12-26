import { useState } from 'react'
import { MonitorSmartphoneIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { useAsync } from '@/lib/use-async'
import { AccountSection } from '../../account-layout'
import { type AccountSession, listSessions, revokeSession } from '../../api'
import { formatDate, refresh } from './helpers'

export function SessionsSection() {
  const sessions = useAsync('portal:account:sessions', listSessions)
  const [toClose, setToClose] = useState<AccountSession>()
  async function close(sessionId: string) {
    await revokeSession(sessionId)
    toast.success('Cerramos esa sesión.')
    refresh()
  }
  return (
    <AccountSection id="seg-sesiones" title="Sesiones abiertas" description="Dispositivos con tu cuenta abierta. Cierra las que no reconozcas.">
      {sessions.status === 'error' ? (
        <ErrorState title="No pudimos cargar tus sesiones" onRetry={sessions.retry} />
      ) : !sessions.data ? (
        <Skeleton className="h-16 max-w-2xl" />
      ) : (
        <ul className="max-w-2xl divide-y divide-ap-line border-y border-ap-line">
          {sessions.data.map((session) => (
            <li key={session.sessionId} className="flex items-center gap-3 py-3">
              <MonitorSmartphoneIcon className="size-5 shrink-0 text-ap-muted" aria-hidden />
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium text-ap-ink">
                  {session.userAgent || 'Dispositivo desconocido'}
                  {session.current ? <span className="ml-2 text-xs font-semibold text-ap-success">Esta sesión</span> : null}
                </p>
                <p className="font-mono text-xs text-ap-muted tabular-nums">
                  {session.ipAddress ?? 'IP desconocida'} · desde {formatDate(session.createdAt)}
                </p>
              </div>
              {session.current ? null : (
                <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => setToClose(session)}>
                  Cerrar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={toClose !== undefined}
        onOpenChange={(next) => {
          if (!next) setToClose(undefined)
        }}
        title={`¿Cerrar la sesión de ${toClose?.userAgent || 'este dispositivo'}?`}
        description="Ese dispositivo saldrá de tu cuenta y tendrá que ingresar de nuevo con tu contraseña."
        confirmLabel="Cerrar sesión"
        loadingText="Cerrando…"
        destructive
        onConfirm={() => close(toClose?.sessionId ?? '')}
      />
    </AccountSection>
  )
}
