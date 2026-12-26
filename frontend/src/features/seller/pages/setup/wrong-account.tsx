import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { useSignOut } from '@/features/auth/hooks'
import { loginPathFor } from '@/features/auth/lib/return-path'
import { SELLER_SETUP_PATH } from '../../hooks'
import { SHELL } from './helpers'

/** Cuenta con sesión que no es la solicitante: ofrece cambiar de cuenta y volver aquí. */
export function WrongAccount() {
  const navigate = useNavigate()
  const { signOut, pending } = useSignOut()
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])

  async function switchAccount() {
    await signOut()
    navigate(loginPathFor(SELLER_SETUP_PATH), { replace: true })
  }

  return (
    <div className={SHELL}>
      <title>Configura tu almacén | Autopartco</title>
      <p className="ap-index mb-2">Almacén / Configuración</p>
      <h1 ref={headingRef} tabIndex={-1} className="text-page-title text-ap-ink outline-none">
        Esta cuenta no puede configurar el almacén
      </h1>
      <p className="mt-2 text-ap-muted" role="status">
        Esta cuenta no tiene una configuración de almacén pendiente. Si el enlace era de otra cuenta, cámbiala.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Button loading={pending} loadingText="Cerrando sesión…" onClick={() => void switchAccount()}>
          Cambiar de cuenta
        </Button>
        <Button variant="outline" nativeButton={false} render={<Link to="/" />}>
          Ir al inicio
        </Button>
      </div>
    </div>
  )
}
