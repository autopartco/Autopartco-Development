import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { EyeIcon, EyeOffIcon, Trash2Icon } from 'lucide-react'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { Button } from '@/components/ui/button'
import { getProductService } from '../../api/product-service'
import type { ProductRow } from '../../api/types'
import { usePortal } from '../../context'
import { focusMain, usePublishProduct } from '../../hooks'

export function EditHeaderActions({ product, rows }: { product: ProductRow; rows: ProductRow[] }) {
  const { storeId, can, invalidateStore } = usePortal()
  const navigate = useNavigate()
  const { setPublished, busyId } = usePublishProduct()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmRetire, setConfirmRetire] = useState(false)
  const published = product.state === 'ACTIVE'
  return (
    <>
      {can('PRODUCT_PUBLISH') ? (
        <Button variant={published ? 'outline' : 'default'} className="h-11 px-4" disabled={busyId === product.id} onClick={() => (published ? setConfirmRetire(true) : void setPublished(product, true))}>
          {published ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
          {published ? 'Retirar del marketplace' : 'Publicar'}
        </Button>
      ) : null}
      {can('PRODUCT_DELETE') ? (
        <Button variant="destructive" className="h-11 px-4" onClick={() => setConfirmDelete(true)}>
          <Trash2Icon aria-hidden />
          Eliminar
        </Button>
      ) : null}
      <ConfirmDialog
        open={confirmRetire}
        onOpenChange={setConfirmRetire}
        title={`¿Retirar “${product.name}” del marketplace?`}
        description="Los compradores dejarán de verlo y de poder comprarlo. No se borra: puedes volver a publicarlo cuando quieras."
        confirmLabel="Retirar producto"
        loadingText="Retirando…"
        destructive
        onConfirm={async () => {
          await setPublished(product, false)
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`¿Eliminar “${product.name}”?`}
        description={`Dejará de verse en el marketplace y se borrarán sus imágenes y sus existencias${rows.length > 1 ? ' en todas las sucursales' : ''}. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar producto"
        destructive
        onConfirm={async () => {
          await (await getProductService()).remove(storeId, product.id)
          invalidateStore()
          toast.success(`Eliminaste “${product.name}”.`)
          navigate(`/portal/${encodeURIComponent(storeId)}/productos`, { replace: true })
          focusMain()
        }}
      />
    </>
  )
}
