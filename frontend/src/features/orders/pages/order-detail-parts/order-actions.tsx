import { useState } from 'react'
import { toast } from 'sonner'
import { FileDownIcon, ReceiptTextIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { openHtmlInNewTab, saveBlob } from '@/lib/download'
import { getOrdersService } from '../../api/orders-service'

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback
}

/** Factura en PDF que adjuntó el almacén. */
export function InvoiceDownload({ orderId, saleId, fileName }: { orderId: string; saleId: string; fileName: string }) {
  const [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    try {
      const service = await getOrdersService()
      saveBlob(await service.invoice(orderId, saleId), fileName)
    } catch (error) {
      toast.error(errorMessage(error, 'No pudimos descargar la factura. Inténtalo de nuevo.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant="outline" size="sm" className="h-11 w-fit sm:h-9" loading={busy} onClick={() => void download()}>
      <FileDownIcon aria-hidden />
      {busy ? 'Descargando…' : 'Descargar factura'}
      <span className="sr-only"> ({fileName})</span>
    </Button>
  )
}

/** Comprobante de compra imprimible (no es la factura). */
export function ReceiptButton({ orderId }: { orderId: string }) {
  const [busy, setBusy] = useState(false)
  async function open() {
    setBusy(true)
    try {
      const service = await getOrdersService()
      await openHtmlInNewTab(() => service.receipt(orderId))
    } catch (error) {
      toast.error(errorMessage(error, 'No pudimos abrir el comprobante. Inténtalo de nuevo.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant="outline" loading={busy} onClick={() => void open()}>
      <ReceiptTextIcon aria-hidden />
      {busy ? 'Abriendo…' : 'Ver comprobante de compra'}
    </Button>
  )
}
