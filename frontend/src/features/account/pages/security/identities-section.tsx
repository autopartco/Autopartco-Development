import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { FormAlert, PasswordField } from '@/components/common/form-fields'
import { ErrorState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { useAsync } from '@/lib/use-async'
import { AccountSection } from '../../account-layout'
import { listIdentities, unlinkIdentity } from '../../api'
import { formatDate, PROVIDER_LABEL, refresh } from './helpers'

export function IdentitiesSection({ passwordSet }: { passwordSet: boolean }) {
  const identities = useAsync('portal:account:identities', listIdentities)
  const [unlinking, setUnlinking] = useState<string | null>(null)
  const [error, setError] = useState<string>()

  const [unlinkPassword, setUnlinkPassword] = useState<string | null>(null)

  function askUnlink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!unlinking) return
    setError(undefined)
    setUnlinkPassword(String(new FormData(event.currentTarget).get('password') ?? ''))
  }

  async function unlink() {
    if (!unlinking) return
    await unlinkIdentity(unlinking, unlinkPassword ?? '')
    toast.success(`Desvinculamos ${PROVIDER_LABEL[unlinking] ?? unlinking}.`)
    setUnlinking(null)
    refresh()
  }

  return (
    <AccountSection
      id="seg-social"
      title="Ingreso con Google"
      description={passwordSet ? 'Métodos de ingreso vinculados a tu cuenta.' : 'Métodos de ingreso vinculados a tu cuenta. Para desvincular Google primero crea una contraseña: así conservas una forma de ingresar.'}
    >
      {identities.status === 'error' ? (
        <ErrorState title="No pudimos cargar los métodos de ingreso" onRetry={identities.retry} />
      ) : !identities.data ? (
        <Skeleton className="h-12 max-w-2xl" />
      ) : identities.data.length === 0 ? (
        <p className="text-sm text-ap-muted">No tienes cuentas externas vinculadas. Puedes vincular Google ingresando con «Continuar con Google» con este mismo correo.</p>
      ) : (
        <ul className="max-w-2xl divide-y divide-ap-line border-y border-ap-line">
          {identities.data.map((identity) => (
            <li key={identity.provider} className="flex flex-col gap-3 py-3">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-ap-ink">{PROVIDER_LABEL[identity.provider] ?? identity.provider}</p>
                  <p className="break-all text-xs text-ap-muted">
                    {identity.email ?? ''} · vinculado el {formatDate(identity.linkedAt)}
                  </p>
                </div>
                {unlinking === identity.provider || !passwordSet ? null : (
                  <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => setUnlinking(identity.provider)}>
                    Desvincular
                  </Button>
                )}
              </div>
              {unlinking === identity.provider ? (
                <form noValidate onSubmit={askUnlink} className="grid max-w-md gap-3">
                  {error ? <FormAlert title="No se desvinculó">{error}</FormAlert> : null}
                  <PasswordField id="social-password" name="password" label="Confirma tu contraseña" hint="Así conservas una forma de ingresar." autoComplete="current-password" required />
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" variant="outline" className="h-11">
                      Desvincular
                    </Button>
                    <Button type="button" variant="ghost" className="h-11" onClick={() => setUnlinking(null)}>
                      Cancelar
                    </Button>
                  </div>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={unlinkPassword !== null}
        onOpenChange={(next) => {
          if (!next) setUnlinkPassword(null)
        }}
        title={`¿Desvincular ${PROVIDER_LABEL[unlinking ?? ''] ?? 'este método de ingreso'}?`}
        description="Ya no podrás ingresar a tu cuenta con este método; usarás tu correo y tu contraseña. Puedes vincularlo de nuevo más adelante."
        confirmLabel="Desvincular"
        loadingText="Desvinculando…"
        destructive
        onConfirm={unlink}
      />
    </AccountSection>
  )
}
