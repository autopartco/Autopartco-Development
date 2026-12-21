import { usePortal } from '../../context'

/**
 * A qué sucursal corresponden las cifras de ventas e inventario. Solo se muestra con varias sucursales activas
 * (con una, todo es del almacén). Mono, como el resto del contexto (§7.3).
 */
export function BranchScope() {
  const { activeBranches, branchName } = usePortal()
  if (activeBranches.length < 2) return null
  return (
    <p className="ap-ref text-ap-muted">
      <span className="sr-only">Cifras de: </span>
      {branchName ? (/^sucursal\b/i.test(branchName) ? branchName : `Sucursal ${branchName}`) : 'Todas las sucursales'}
    </p>
  )
}
