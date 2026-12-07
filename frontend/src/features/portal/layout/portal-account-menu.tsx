import { useContext } from 'react'
import { HeaderAccount } from '@/features/auth/components/account-menu'
import { PortalContext } from '../context'

/**
 * Menú de cuenta del portal: el mismo de la cabecera del marketplace (opciones según el tipo
 * de cuenta, en `features/auth/lib/account-menu-items.ts`). En `/portal` (sin almacén elegido)
 * no hay contexto y ofrece «Ir a mi almacén».
 */
export function PortalAccountMenu() {
  const portal = useContext(PortalContext)
  return (
    // Dentro de un almacén la campana es el centro de avisos del portal; en `/portal` queda la de la cuenta.
    <HeaderAccount area="portal" storeId={portal?.storeId} bell={portal === undefined} />
  )
}
