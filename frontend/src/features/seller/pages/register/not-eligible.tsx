import { Link } from 'react-router'
import { StoreIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AuthShell } from '@/features/auth/components/auth-shell'
import { CRUMBS } from './constants'

export function NotEligible({ kind }: { kind: 'store' | 'other' }) {
  return (
    <AuthShell
      width="wide"
      crumbs={CRUMBS}
      label="Para almacenes"
      title={kind === 'store' ? 'Tu cuenta ya administra un almacén' : 'Esta cuenta no puede solicitar un almacén'}
    >
      <title>Registrar almacén | Autopartco</title>
      <div className="flex flex-col items-start gap-5">
        <div className="flex items-start gap-3 rounded-r-md border-l-2 border-ap-graphite bg-ap-paper p-4 text-sm text-ap-ink">
          <StoreIcon className="mt-0.5 size-4 shrink-0 text-ap-muted" aria-hidden />
          <p>
            {kind === 'store'
              ? 'Administra tu almacén, sus productos, pedidos y plan desde el portal. Para registrar otro almacén, escríbenos.'
              : 'Solo una cuenta de cliente puede solicitar un almacén. Ingresa con tu cuenta de cliente para enviar la solicitud.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {kind === 'store' ? (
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
