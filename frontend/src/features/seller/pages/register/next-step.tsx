import type { StoreApplicationStatus } from '../../api/types'

/** Qué sigue según el estado que devolvió el servidor. */
export function NextStep({ status, email }: { status: StoreApplicationStatus; email: string }) {
  switch (status) {
    case 'PENDING_REVIEW':
      return (
        <>
          Revisaremos tus documentos y te escribiremos a <strong>{email}</strong>. Si la aprobamos, te enviaremos un enlace
          para configurar tu almacén. Elegirás tu plan después de la aprobación; mientras tanto quedas con la prueba gratuita.
        </>
      )
    case 'CONFIGURATION_PENDING':
      return (
        <>
          Te enviamos a <strong>{email}</strong> un enlace para subir el logo y el banner de tu almacén. Ábrelo para terminar
          la configuración.
        </>
      )
    case 'ACTIVE':
      return 'Tu almacén ya está activo. Entra al portal para administrarlo. Si no ves el portal en tu menú, cierra sesión y vuelve a ingresar.'
    case 'REJECTED':
      return 'Esta solicitud no fue aprobada. Puedes enviar una nueva con los datos corregidos.'
  }
}
