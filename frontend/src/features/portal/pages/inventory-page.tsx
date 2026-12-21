import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { ArrowLeftRightIcon, DownloadIcon, PackageIcon, PlusIcon, UploadIcon } from 'lucide-react'
import { EmptyState } from '@/components/common/states'
import { PageHeader } from '@/components/common/workspace-header'
import { Button } from '@/components/ui/button'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { getInventoryService } from '../api/inventory-service'
import { getProductService } from '../api/product-service'
import { CsvImportDialog } from '../components/csv-import-dialog'
import { InventoryTabs, MIN_BRANCHES_TO_TRANSFER, TransfersRequirement } from '../components/inventory-tabs'
import { QueryBoundary } from '../components/query-boundary'
import { usePortal } from '../context'
import { useActiveBranches, useBranchSearchParam, useStoreQuery } from '../hooks'
import { inventoryErrorMessage, saveFile } from '../lib/inventory'
import { InventoryView } from './inventory/inventory-view'

/** `/portal/:storeId/inventario`: existencias por sucursal, ajustes con motivo, stock bajo y CSV. */
export default function PortalInventoryPage() {
  const { storeId, can } = usePortal()
  const exportBranch = useBranchSearchParam()
  const [importing, setImporting] = useState(false)
  const { branches, known } = useActiveBranches()
  const products = useStoreQuery('products', async (id) => (await getProductService()).list(id))
  const base = `/portal/${encodeURIComponent(storeId)}`
  const exporter = useSubmitOnce(async (branchId: string | undefined) => {
    const file = await (await getInventoryService()).exportCsv(storeId, branchId)
    saveFile(file.blob, file.filename)
  })

  async function exportCsv() {
    const result = await exporter.run(exportBranch || undefined)
    if (result.status === 'ok') toast.success('Descargamos el inventario en un archivo CSV.')
    else if (result.status === 'error') toast.error(inventoryErrorMessage(result.error, 'No pudimos descargar el inventario. Inténtalo de nuevo.'))
  }

  const canTransfer = known && branches.length >= MIN_BRANCHES_TO_TRANSFER && can('INVENTORY_TRANSFER')

  return (
    <>
      <title>Inventario | Autopartco</title>
      <PageHeader
        title="Inventario"
        help="Ajusta con motivo, revisa el stock bajo y mueve o actualiza tu inventario por sucursal."
        actions={
          <>
            <Button variant="outline" className="h-11 px-4" loading={exporter.pending} onClick={() => void exportCsv()}>
              <DownloadIcon aria-hidden />
              {exporter.pending ? 'Descargando…' : 'Exportar CSV'}
            </Button>
            {can('PRODUCT_UPDATE') && can('INVENTORY_ADJUST') ? (
              <Button variant="outline" className="h-11 px-4" onClick={() => setImporting(true)}>
                <UploadIcon aria-hidden />
                Importar CSV
              </Button>
            ) : null}
            {canTransfer ? (
              <Button variant="outline" className="h-11 px-4" nativeButton={false} render={<Link to={`${base}/inventario/transferencias`} />}>
                <ArrowLeftRightIcon aria-hidden />
                Transferir
              </Button>
            ) : null}
            {can('PRODUCT_CREATE') ? (
              <Button className="h-11 px-4" nativeButton={false} render={<Link to={`${base}/productos/nuevo`} />}>
                <PlusIcon aria-hidden />
                Agregar producto
              </Button>
            ) : null}
          </>
        }
      />
      <InventoryTabs />
      <QueryBoundary result={products} what="el inventario" keepPrevious>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState icon={<PackageIcon />} title="Aún no hay productos" description="Agrega tu primer producto con sus existencias para verlo aquí por sucursal.">
              {can('PRODUCT_CREATE') ? (
                <Button variant="outline" className="h-11 px-4" nativeButton={false} render={<Link to={`${base}/productos/nuevo`} />}>
                  <PlusIcon aria-hidden />
                  Agregar producto
                </Button>
              ) : null}
            </EmptyState>
          ) : (
            <InventoryView rows={rows} />
          )
        }
      </QueryBoundary>
      {known && branches.length < MIN_BRANCHES_TO_TRANSFER && can('INVENTORY_TRANSFER') ? <TransfersRequirement className="mt-8" /> : null}
      <CsvImportDialog open={importing} onOpenChange={setImporting} />
    </>
  )
}
