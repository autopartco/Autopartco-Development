import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { PasswordField } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { AccountSection } from '../../account-layout'
import { changePassword } from '../../api'
import { CreatePasswordNotice } from './create-password-notice'
import { message, PASSWORD_RULE, refresh } from './helpers'

export function PasswordSection({ email, passwordSet }: { email: string; passwordSet: boolean }) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const current = String(data.get('current') ?? '')
    const next = String(data.get('next') ?? '')
    const repeat = String(data.get('repeat') ?? '')
    const found: Record<string, string> = {}
    if (!current) found.current = 'Escribe tu contraseña actual.'
    if (!PASSWORD_RULE.test(next)) found.next = 'De 8 a 72 caracteres, con mayúscula, minúscula, número y carácter especial.'
    else if (next === current) found.next = 'Debe ser distinta de la actual.'
    if (repeat !== next) found.repeat = 'Las contraseñas no coinciden.'
    setErrors(found)
    if (Object.keys(found).length > 0) {
      document.getElementById(`clave-${Object.keys(found)[0]}`)?.focus()
      return
    }
    setBusy(true)
    try {
      await changePassword(current, next)
      form.reset()
      toast.success('Cambiamos tu contraseña y cerramos las demás sesiones.')
      refresh()
    } catch (error) {
      if (error instanceof ApiError && error.code === 'INVALID_PASSWORD') setErrors({ current: error.message })
      else toast.error(message(error, 'No pudimos cambiar la contraseña.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountSection
      id="seg-clave"
      title="Contraseña"
      description={passwordSet ? 'Al cambiarla cerramos las demás sesiones abiertas.' : undefined}
    >
      {!passwordSet ? (
        <CreatePasswordNotice email={email}>Ingresas con Google. Crea una contraseña para poder ingresar también con tu correo.</CreatePasswordNotice>
      ) : (
      <form noValidate onSubmit={(event) => void submit(event)} className="grid max-w-md gap-4">
        <PasswordField id="clave-current" name="current" label="Contraseña actual" autoComplete="current-password" error={errors.current} />
        <PasswordField id="clave-next" name="next" label="Nueva contraseña" autoComplete="new-password" hint="Mínimo 8 caracteres con mayúscula, minúscula, número y carácter especial." error={errors.next} />
        <PasswordField id="clave-repeat" name="repeat" label="Repite la nueva contraseña" autoComplete="new-password" error={errors.repeat} />
        <Button type="submit" className="h-11 w-fit px-5" loading={busy}>
          Cambiar contraseña
        </Button>
      </form>
      )}
    </AccountSection>
  )
}
