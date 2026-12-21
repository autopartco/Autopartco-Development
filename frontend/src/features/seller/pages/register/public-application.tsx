import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { AuthShell } from '@/features/auth/components/auth-shell'
import { CheckEmail } from '@/features/auth/components/check-email'
import type { SellerApplicationResult } from '../../api/types'
import { ApplicationForm } from './application-form'
import { CRUMBS, LINK_CLASS, LOGIN_FOR_SELLER } from './constants'
import { StatusPanel } from './layout'

export function PublicApplication() {
  const [result, setResult] = useState<SellerApplicationResult>()

  if (result) {
    return (
      <AuthShell width="wide" crumbs={CRUMBS} label="Solicitud enviada" title="Recibimos tu solicitud">
        <title>Solicitud enviada | Autopartco</title>
        <CheckEmail email={result.email} sent={result.verificationEmailSent}>
          <div className="mt-2 w-full">
            <StatusPanel businessName={result.businessName} status={result.status}>
              Revisaremos tus documentos. Si la aprobamos, te enviaremos un enlace para configurar tu almacén. Elegirás tu
              plan después de la aprobación; mientras tanto quedas con la prueba gratuita.
            </StatusPanel>
          </div>
          <Button variant="outline" nativeButton={false} render={<Link to="/" />}>
            Ir al inicio
          </Button>
        </CheckEmail>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      width="wide"
      crumbs={CRUMBS}
      label="Para almacenes"
      title="Registra tu almacén"
      description={
        <>
          <p>Crea tu cuenta y envía los documentos. Vende repuestos, ofrece servicios o haz las dos cosas. Revisamos cada solicitud antes de publicar tu almacén.</p>
          <p className="mt-2 text-sm">
            ¿Ya tienes cuenta en Autopartco?{' '}
            <Link to={LOGIN_FOR_SELLER} className={LINK_CLASS}>
              Ingresa
            </Link>{' '}
            y solicita el almacén con ella.
          </p>
        </>
      }
    >
      <title>Registrar almacén | Autopartco</title>
      <ApplicationForm mode={{ kind: 'public', onResult: setResult }} />
    </AuthShell>
  )
}
