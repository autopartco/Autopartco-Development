import { useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2Icon } from 'lucide-react'
import { FormAlert } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { AuthShell } from '@/features/auth/components/auth-shell'
import { actionErrorMessage } from '@/lib/errors'
import { useLinkToken } from '@/lib/use-link-token'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { getCoverageService } from '../api/coverage-service'

/**
 * `/avisos/baja#token=`: enlace del correo «Ya hay almacenes cerca». Borra la solicitud solo al pulsar el botón
 * (`POST …/waitlist/unsubscribe`), para que abrir o previsualizar el enlace no borre nada.
 */
export default function WaitlistUnsubscribePage() {
  const token = useLinkToken()
  const [done, setDone] = useState(false)
  const submit = useSubmitOnce(async (value: string) => (await getCoverageService()).unsubscribe(value))

  async function confirm() {
    const result = await submit.run(token)
    if (result.status === 'ok') setDone(true)
  }

  return (
    <AuthShell crumbs={[{ label: 'Inicio', to: '/' }, { label: 'Avisos de cobertura' }]} label="Avisos" title="Borrar mi solicitud de aviso">
      <title>Borrar aviso de cobertura | Autopartco</title>
      {!token ? (
        <FormAlert title="El enlace no trae el código de la solicitud.">
          <p>Abre de nuevo el enlace del correo o escríbenos desde la política de datos.</p>
        </FormAlert>
      ) : done ? (
        <div role="status" className="flex flex-col items-start gap-4">
          <p className="flex items-start gap-2 text-lg font-semibold">
            <CheckCircle2Icon className="mt-1 size-5 shrink-0 text-ap-success" aria-hidden />
            Listo. Borramos tu solicitud y el lugar que dejaste.
          </p>
          <Button variant="outline" className="h-11 px-4" nativeButton={false} render={<Link to="/" />}>
            Ir al inicio
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-4">
          {submit.error ? (
            <FormAlert title="No pudimos borrar la solicitud">
              {actionErrorMessage(submit.error, 'Inténtalo de nuevo en unos minutos.')}
            </FormAlert>
          ) : null}
          <p className="text-ap-ink">Borraremos el lugar y, si aún no te avisamos, también tu correo.</p>
          <Button className="h-11 px-4" loading={submit.pending} loadingText="Borrando…" onClick={() => void confirm()}>
            Borrar mi solicitud
          </Button>
        </div>
      )}
    </AuthShell>
  )
}
