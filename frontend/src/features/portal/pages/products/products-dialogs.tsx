import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { getProductService } from '../../api/product-service'
import type { ProductBulkInput, ProductRow } from '../../api/types'
import { BulkPriceDialog, type BulkPriceInput } from '../../components/bulk-price-dialog'
import { focusMain } from '../../hooks'

interface ProductsDialogsProps {
  storeId: string
  count: number
  branches: { value: string; label: string }[]
  invalidateStore: () => void
  toDelete: ProductRow | undefined
  setToDelete: (row: ProductRow | undefined) => void
  toRetire: ProductRow | undefined
  setToRetire: (row: ProductRow | undefined) => void
  setPublished: (row: Pick<ProductRow, 'id' | 'name'>, published: boolean) => Promise<unknown>
  bulkPublish: 'PUBLISH' | 'UNPUBLISH' | undefined
  setBulkPublish: (value: 'PUBLISH' | 'UNPUBLISH' | undefined) => void
  publishSelected: (action: 'PUBLISH' | 'UNPUBLISH') => Promise<void>
  confirmBulkDelete: boolean
  setConfirmBulkDelete: (open: boolean) => void
  runBulk: (input: Omit<ProductBulkInput, 'productIds'>) => Promise<void>
  priceOpen: boolean
  setPriceOpen: (open: boolean) => void
  adjustPrices: (input: BulkPriceInput) => Promise<void>
}

export function ProductsDialogs({ storeId, count, branches, invalidateStore, toDelete, setToDelete, toRetire, setToRetire, setPublished, bulkPublish, setBulkPublish, publishSelected, confirmBulkDelete, setConfirmBulkDelete, runBulk, priceOpen, setPriceOpen, adjustPrices }: ProductsDialogsProps) {
  return (
    <>
      <ConfirmDialog
        open={toDelete !== undefined}
        onOpenChange={(open) => !open && setToDelete(undefined)}
        title={`¿Eliminar “${toDelete?.name ?? ''}”?`}
        description="El producto dejará de verse en el marketplace y en tu inventario, con sus imágenes y existencias. Esta acción no se puede deshacer."
        confirmLabel="Eliminar producto"
        destructive
        onConfirm={async () => {
          if (!toDelete) return
          await (await getProductService()).remove(storeId, toDelete.id)
          invalidateStore()
          toast.success(`Eliminaste “${toDelete.name}”.`)
          focusMain()
        }}
      />

      <ConfirmDialog
        open={toRetire !== undefined}
        onOpenChange={(open) => !open && setToRetire(undefined)}
        title={`¿Retirar “${toRetire?.name ?? ''}” del marketplace?`}
        description="Los compradores dejarán de verlo y de poder comprarlo. No se borra: puedes volver a publicarlo cuando quieras."
        confirmLabel="Retirar producto"
        loadingText="Retirando…"
        destructive
        onConfirm={async () => {
          if (toRetire) await setPublished(toRetire, false)
        }}
      />

      <ConfirmDialog
        open={bulkPublish !== undefined}
        onOpenChange={(open) => !open && setBulkPublish(undefined)}
        title={
          bulkPublish === 'PUBLISH'
            ? `¿Publicar ${count === 1 ? 'el producto seleccionado' : `${count} productos`}?`
            : `¿Retirar ${count === 1 ? 'el producto seleccionado' : `${count} productos`} del marketplace?`
        }
        description={
          bulkPublish === 'PUBLISH'
            ? 'Los compradores podrán verlos y comprarlos en el marketplace. Los que no cumplan los requisitos se omiten y verás el detalle.'
            : 'Los compradores dejarán de verlos y de poder comprarlos. No se borran: puedes volver a publicarlos cuando quieras.'
        }
        confirmLabel={bulkPublish === 'PUBLISH' ? 'Publicar' : 'Retirar'}
        loadingText={bulkPublish === 'PUBLISH' ? 'Publicando…' : 'Retirando…'}
        destructive={bulkPublish === 'UNPUBLISH'}
        onConfirm={async () => {
          if (bulkPublish) await publishSelected(bulkPublish)
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        onOpenChange={setConfirmBulkDelete}
        title={`¿Eliminar ${count === 1 ? 'el producto seleccionado' : `${count} productos`}?`}
        description="Dejarán de verse en el marketplace y en tu inventario, con sus imágenes y existencias en todas las sucursales. Se eliminan todos o ninguno. Esta acción no se puede deshacer."
        confirmLabel={count === 1 ? 'Eliminar producto' : `Eliminar ${count} productos`}
        destructive
        onConfirm={async () => {
          await runBulk({ action: 'DELETE' })
          focusMain()
        }}
      />

      <BulkPriceDialog
        open={priceOpen}
        onOpenChange={setPriceOpen}
        count={count}
        branches={branches}
        onSubmit={adjustPrices}
      />
    </>
  )
}
