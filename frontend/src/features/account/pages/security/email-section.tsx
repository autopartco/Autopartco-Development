import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { FormAlert, PasswordField, TextField } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { useSignOut } from '@/features/auth/hooks'
import { AccountSection } from '../../account-layout'
import { confirmEmailChange, requestEmailChange } from '../../api'
import { CreatePasswordNotice } from './create-password-notice'
import { message } from './helpers'

export function EmailSection({ email, passwordSet }: { email: string; passwordSet: boolean }) {
  const { signOut } = useSignOut()
  const [step, setStep] = useState<{ newEmail: string } | null>(null)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const newEmail = String(data.get('newEmail') ?? '').trim()
    const password = String(data.get('password') ?? '')
    setError(undefined)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      setError('Escribe un correo válido.')
      return
    }
    if (!password) {
      setError('Confirma tu contraseña.')
      return
    }
    setBusy(true)
    try {
      const result = await requestEmailChange(newEmail, password)
      if (!result.sent) toast.info(`Espera ${result.retryAfterSeconds} segundos para pedir otro código.`)
      setStep({ newEmail })
    } catch (failure) {
      setError(message(failure, 'No pudimos enviar el código.'))
    } finally {
      setBusy(false)
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!step) return
    const code = String(new FormData(event.currentTarget).get('code') ?? '').trim()
    setBusy(true)
    setError(undefined)
    try {
      await confirmEmailChange(step.newEmail, code)
      toast.success('Cambiamos tu correo. Ingresa de nuevo con el correo nuevo.')
      await signOut()
    } catch (failure) {
      setError(message(failure, 'No pudimos confirmar el código.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountSection id="seg-correo" title="Correo" description={<>Ingresas con <strong className="break-all text-ap-ink">{email}</strong>. Te enviaremos un código al correo nuevo; al confirmarlo deberás ingresar otra vez.</>}>
      {error ? <FormAlert title="No se completó el cambio">{error}</FormAlert> : null}
      {!passwordSet ? (
        <CreatePasswordNotice email={email}>Para cambiar el correo debes confirmar tu contraseña. Créala primero con un enlace a tu correo actual.</CreatePasswordNotice>
      ) : step ? (
        <form noValidate onSubmit={(event) => void confirm(event)} className="grid max-w-md gap-4">
          <p className="text-sm text-ap-ink">
            Enviamos un código a <strong className="break-all">{step.newEmail}</strong>. Vence en 15 minutos.
          </p>
          <TextField id="correo-code" name="code" label="Código" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11 px-5" loading={busy} loadingText="Confirmando…">
              Confirmar correo
            </Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => setStep(null)}>
              Usar otro correo
            </Button>
          </div>
        </form>
      ) : (
        <form noValidate onSubmit={(event) => void request(event)} className="grid max-w-md gap-4">
          <TextField id="correo-new" name="newEmail" type="email" label="Correo nuevo" autoComplete="email" maxLength={100} required />
          <PasswordField id="correo-password" name="password" label="Tu contraseña" autoComplete="current-password" />
          <Button type="submit" className="h-11 w-fit px-5" loading={busy} loadingText="Enviando…">
            Enviar código
          </Button>
        </form>
      )}
    </AccountSection>
  )
}
