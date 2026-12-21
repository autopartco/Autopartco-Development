import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { FormAlert } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { SimulatedNotice, AuthShell } from '@/features/auth/components/auth-shell'
import { invalidateAsync } from '@/lib/use-async'
import { getSellerApplicationService } from '../../api/seller-service'
import { SELLER_CACHE_PREFIX } from '../../hooks'
import { OPEN_APPLICATION_STATUSES, type CurrentUserApplicationResult, type MyStoreApplication } from '../../api/types'
import { ApplicationForm } from './application-form'
import { CRUMBS } from './constants'
import { formatDate } from './helpers'
import { Loading, StatusPanel } from './layout'
import { NextStep } from './next-step'

type ApplicationsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; open?: MyStoreApplication; rejected?: MyStoreApplication }

/** La más reciente primero: el backend no garantiza el orden. */
function newestFirst(list: MyStoreApplication[]): MyStoreApplication[] {
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

async function fetchApplications(): Promise<ApplicationsState> {
  try {
    const service = await getSellerApplicationService()
    const list = newestFirst(await service.myApplications())
    return {
      status: 'ready',
      open: list.find((application) => OPEN_APPLICATION_STATUSES.includes(application.status)),
      rejected: list.find((application) => application.status === 'REJECTED'),
    }
  } catch {
    return { status: 'error' }
  }
}

export function CustomerApplication({ email }: { email: string }) {
  const [state, setState] = useState<ApplicationsState>({ status: 'loading' })
  const [created, setCreated] = useState<{ result: CurrentUserApplicationResult; businessName: string }>()

  /** Recarga a petición (reintento o solicitud abierta detectada al enviar). */
  const load = useCallback(() => {
    setState({ status: 'loading' })
    void fetchApplications().then(setState)
  }, [])

  useEffect(() => {
    let active = true
    void fetchApplications().then((next) => active && setState(next))
    return () => {
      active = false
    }
  }, [])

  if (created) {
    return (
      <AuthShell width="wide" crumbs={CRUMBS} label="Solicitud enviada" title="Recibimos tu solicitud">
        <title>Solicitud enviada | Autopartco</title>
        <div className="flex flex-col items-start gap-5">
          <StatusPanel businessName={created.businessName} status={created.result.status}>
            <NextStep status={created.result.status} email={email} />
          </StatusPanel>
          <p className="text-sm text-ap-muted">
            La solicitud quedó asociada a tu cuenta; no necesitas verificar otro correo.
          </p>
          <Button variant="outline" nativeButton={false} render={<Link to="/" />}>
            Ir al inicio
          </Button>
          <SimulatedNotice />
        </div>
      </AuthShell>
    )
  }

  if (state.status === 'loading') return <Loading message="Consultando tus solicitudes de almacén…" />

  if (state.status === 'error') {
    return (
      <AuthShell width="wide" crumbs={CRUMBS} label="Para almacenes" title="Registra tu almacén">
        <title>Registrar almacén | Autopartco</title>
        <div className="flex flex-col items-start gap-4">
          <FormAlert title="No pudimos consultar tus solicitudes de almacén.">
            Revisa tu conexión e inténtalo de nuevo.
          </FormAlert>
          <Button onClick={() => void load()}>
            Reintentar
          </Button>
        </div>
      </AuthShell>
    )
  }

  if (state.open) {
    const open = state.open
    const date = formatDate(open.createdAt)
    return (
      <AuthShell
        width="wide"
        crumbs={CRUMBS}
        label="Para almacenes"
        title="Ya tienes una solicitud en curso"
        description={<p>Solo puedes tener una solicitud de almacén abierta a la vez.</p>}
      >
        <title>Tu solicitud de almacén | Autopartco</title>
        <div className="flex flex-col items-start gap-5">
          <StatusPanel businessName={open.businessName} status={open.status}>
            {date ? <p className="mb-2">Enviada el {date}.</p> : null}
            <p>
              <NextStep status={open.status} email={email} />
            </p>
          </StatusPanel>
          <div className="flex flex-wrap gap-2">
            {open.status === 'ACTIVE' ? (
              <Button nativeButton={false} render={<Link to="/portal" />}>
                Ir al portal del almacén
              </Button>
            ) : null}
            <Button variant="outline" nativeButton={false} render={<Link to="/" />}>
              Ir al inicio
            </Button>
          </div>
        </div>
      </AuthShell>
    )
  }

  const rejected = state.rejected
  return (
    <AuthShell
      width="wide"
      crumbs={CRUMBS}
      label="Para almacenes"
      title="Registra tu almacén"
      description={
        <p>
          Solicitarás el almacén con tu cuenta <strong className="font-semibold text-ap-ink">{email}</strong>. Envía los
          datos del almacén y los documentos; revisamos cada solicitud antes de publicarlo.
        </p>
      }
    >
      <title>Registrar almacén | Autopartco</title>
      <ApplicationForm
        mode={{
          kind: 'current-user',
          email,
          onResult: (result, businessName) => {
            // El menú y los CTA del marketplace pasan a "Ver mi solicitud".
            invalidateAsync(SELLER_CACHE_PREFIX)
            setCreated({ result, businessName })
          },
          onAlreadyOpen: () => void load(),
        }}
        notice={
          rejected ? (
            <FormAlert tone="info" title={`Tu solicitud anterior para ${rejected.businessName} no fue aprobada.`}>
              {rejected.reviewNotes ? <p className="mb-1">Motivo: {rejected.reviewNotes}</p> : null}
              <p>Puedes enviar una nueva con los datos y documentos corregidos.</p>
            </FormAlert>
          ) : undefined
        }
      />
    </AuthShell>
  )
}
