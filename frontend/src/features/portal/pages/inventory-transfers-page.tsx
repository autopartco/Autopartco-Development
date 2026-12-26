import { AccessState } from '@/components/common/states'
import { PageHeader } from '@/components/common/workspace-header'
import { InventoryTabs, MIN_BRANCHES_TO_TRANSFER, TransfersRequirement } from '../components/inventory-tabs'
import { QueryBoundary } from '../components/query-boundary'
import { usePortal } from '../context'
import { useActiveBranches } from '../hooks'
import { NewTransfer } from './inventory-transfers/new-transfer'
import { TransferHistory } from './inventory-transfers/transfer-history'

/** `/portal/:storeId/inventario/transferencias`: mover inventario entre sucursales e historial. */
export default function PortalInventoryTransfersPage() {
  const { can } = usePortal()
  const { branches, known, result } = useActiveBranches()
  const mayTransfer = can('INVENTORY_TRANSFER')

  return (
    <>
      <title>Transferencias de inventario | Autopartco</title>
      <PageHeader title="Transferencias" help="El cambio es inmediato y queda en el historial de movimientos." />
      <InventoryTabs />
      <QueryBoundary result={result} what="tus sucursales">
        {() => (
          <div className="flex flex-col gap-8">
            {!known ? (
              <AccessState title="No puedes ver las sucursales" description="Para transferir inventario necesitas permiso para ver las sucursales del almacén. Pídelo a quien administra tu almacén." />
            ) : branches.length < MIN_BRANCHES_TO_TRANSFER ? (
              <TransfersRequirement />
            ) : mayTransfer ? (
              <NewTransfer branches={branches} />
            ) : (
              <AccessState title="Solo puedes consultar el historial" description="Tu cuenta no tiene permiso para transferir inventario. Si lo necesitas, pídelo a quien administra tu almacén." />
            )}
            {known ? <TransferHistory branches={branches} /> : null}
          </div>
        )}
      </QueryBoundary>
    </>
  )
}
