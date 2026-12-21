import { Link } from 'react-router'
import { LINK_CLASS } from './constants'

export function VerifyEmailBody({ email }: { email: string }) {
  return (
    <>
              Abre el enlace que te enviamos a <strong>{email}</strong> cuando creaste la cuenta (revisa también la carpeta
              de spam). Después vuelve a esta página y envía la solicitud.
            </>
  )
}

export function CustomerOnlyBody() {
  return (
            <>
              Esta cuenta ya tiene otro tipo de acceso. Si administras un almacén,{' '}
              <Link to="/portal" className={LINK_CLASS}>
                entra al portal
              </Link>
              .
            </>
  )
}
