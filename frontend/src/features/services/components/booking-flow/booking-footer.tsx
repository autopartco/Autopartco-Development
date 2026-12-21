import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { DialogFooter } from '@/components/ui/dialog'
import type { Phase } from './booking-flow-support'

interface BookingFooterProps {
  phase: Phase
  single: boolean
  branchId: string | undefined
  startsAt: string | undefined
  ready: boolean
  hasSession: boolean
  loginHref: string
  sending: boolean
  onGo: (phase: Phase) => void
  onDetails: () => void
  onSend: () => void
  onClose: () => void
}

/** Botones del pie en la ventana de agenda, según el paso. */
export function BookingFooter({ phase, single, branchId, startsAt, ready, hasSession, loginHref, sending, onGo, onDetails, onSend, onClose }: BookingFooterProps) {
  return (
        <DialogFooter>
          {phase === 'sede' ? (
            <Button className="h-11 px-4" disabled={!branchId} onClick={() => onGo('hora')}>
              Continuar
            </Button>
          ) : null}
          {phase === 'hora' ? (
            <>
              {!single ? (
                <Button variant="outline" className="h-11 px-4" onClick={() => onGo('sede')}>
                  Atrás
                </Button>
              ) : null}
              {startsAt && ready && !hasSession ? (
                <Link to={loginHref} className={buttonVariants({ className: 'h-11 px-4' })}>
                  Ingresar para continuar
                </Link>
              ) : (
                <Button className="h-11 px-4" disabled={!startsAt || !hasSession} onClick={() => onGo('datos')}>
                  Continuar
                </Button>
              )}
            </>
          ) : null}
          {phase === 'datos' ? (
            <>
              <Button variant="outline" className="h-11 px-4" onClick={() => onGo('hora')}>
                Atrás
              </Button>
              <Button className="h-11 px-4" onClick={onDetails}>
                Continuar
              </Button>
            </>
          ) : null}
          {phase === 'confirmar' ? (
            <>
              <Button variant="outline" className="h-11 px-4" disabled={sending} onClick={() => onGo('datos')}>
                Atrás
              </Button>
              <Button className="h-11 px-4" loading={sending} loadingText="Enviando…" onClick={() => onSend()}>
                Confirmar cita
              </Button>
            </>
          ) : null}
          {phase === 'listo' ? (
            <Button variant="outline" className="h-11 px-4" onClick={onClose}>
              Cerrar
            </Button>
          ) : null}
        </DialogFooter>
  )
}
