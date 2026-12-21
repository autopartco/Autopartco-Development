import { useState } from 'react'
import { toast } from 'sonner'
import { FormAlert } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { getAuthService } from '@/features/auth/api/auth-service'
import { message } from './helpers'

/** Cuenta creada con Google sin contraseña: se crea con el enlace de recuperación, que prueba el control del correo. */
export function CreatePasswordNotice({ email, children }: { email: string; children: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')

  async function send() {
    setState('busy')
    try {
      await (await getAuthService()).requestPasswordRecovery(email)
      setState('sent')
    } catch (error) {
      setState('idle')
      toast.error(message(error, 'No pudimos enviar el enlace.'))
    }
  }

  return (
    <div className="flex max-w-md flex-col gap-3">
      <FormAlert tone="info" title="Aún no tienes contraseña">
        {state === 'sent' ? <>Te enviamos un enlace a <strong className="break-all">{email}</strong> para crearla.</> : children}
      </FormAlert>
      {state === 'sent' ? null : (
        <Button className="h-11 w-fit px-5" disabled={state === 'busy'} onClick={() => void send()}>
          {state === 'busy' ? 'Enviando…' : 'Enviarme el enlace para crearla'}
        </Button>
      )}
    </div>
  )
}
