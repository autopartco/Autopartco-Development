import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { FormAlert, PasswordField, TextField } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { AccountSection } from '../../account-layout'
import { confirmTwoFactor, disableTwoFactorWithPassword, requestTwoFactor } from '../../api'
import { message, refresh } from './helpers'

export function TwoFactorSection({ enabled, social }: { enabled: boolean; social: boolean }) {
  const [pending, setPending] = useState<'ENABLE' | 'DISABLE' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [disablePassword, setDisablePassword] = useState<string | null>(null)

  async function start(action: 'ENABLE' | 'DISABLE') {
    setError(undefined)
    setBusy(true)
    try {
      const result = await requestTwoFactor(action)
      if (!result.sent) toast.info(`Espera ${result.retryAfterSeconds} segundos para pedir otro código.`)
      setPending(action)
    } catch (failure) {
      setError(message(failure, 'No pudimos enviar el código.'))
    } finally {
      setBusy(false)
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pending) return
    const code = String(new FormData(event.currentTarget).get('code') ?? '').trim()
    setBusy(true)
    setError(undefined)
    try {
      await confirmTwoFactor(code, pending)
      toast.success(pending === 'ENABLE' ? 'Activamos la verificación en dos pasos.' : 'Desactivamos la verificación en dos pasos.')
      setPending(null)
      refresh()
    } catch (failure) {
      setError(message(failure, 'El código no es válido.'))
    } finally {
      setBusy(false)
    }
  }

  function askDisableWithPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(undefined)
    setDisablePassword(String(new FormData(event.currentTarget).get('password') ?? ''))
  }

  async function disableWithPassword() {
    await disableTwoFactorWithPassword(disablePassword ?? '')
    toast.success('Desactivamos la verificación en dos pasos.')
    refresh()
  }

  return (
    <AccountSection
      id="seg-2fa"
      title="Verificación en dos pasos"
      description="Al ingresar te pediremos además un código que enviamos a tu correo."
      aside={<span className={enabled ? 'text-sm font-semibold text-ap-success' : 'text-sm text-ap-muted'}>{enabled ? 'Activa' : 'Desactivada'}</span>}
    >
      {error ? <FormAlert title="No se completó">{error}</FormAlert> : null}
      {pending ? (
        <form noValidate onSubmit={(event) => void confirm(event)} className="grid max-w-md gap-4">
          <TextField id="dospasos-code" name="code" label="Código enviado a tu correo" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11 px-5" loading={busy}>
              {pending === 'ENABLE' ? 'Activar' : 'Desactivar'}
            </Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => setPending(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : !enabled ? (
        <Button className="h-11 w-fit px-5" loading={busy} onClick={() => void start('ENABLE')}>
          Activar verificación en dos pasos
        </Button>
      ) : social ? (
        <Button variant="outline" className="h-11 w-fit px-5" loading={busy} onClick={() => void start('DISABLE')}>
          Desactivar con un código
        </Button>
      ) : (
        <form noValidate onSubmit={askDisableWithPassword} className="grid max-w-md gap-4">
          <PasswordField id="dospasos-password" name="password" label="Confirma tu contraseña para desactivarla" autoComplete="current-password" required />
          <Button type="submit" variant="outline" className="h-11 w-fit px-5" loading={busy}>
            Desactivar
          </Button>
        </form>
      )}
      <ConfirmDialog
        open={disablePassword !== null}
        onOpenChange={(next) => {
          if (!next) setDisablePassword(null)
        }}
        title="¿Desactivar la verificación en dos pasos?"
        description="Tu cuenta quedará protegida solo con la contraseña, sin el código por correo al ingresar. Puedes volver a activarla cuando quieras."
        confirmLabel="Desactivar verificación"
        loadingText="Desactivando…"
        destructive
        onConfirm={disableWithPassword}
      />
    </AccountSection>
  )
}
