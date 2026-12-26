import { QueryBoundary } from '../../components/query-boundary'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatNumber, pluralize } from '@/lib/format'
import { getInventoryService } from '../../api/inventory-service'
import type { StockTransfer } from '../../api/types'
import { useStoreQuery } from '../../hooks'
import { actorLabel } from '../../lib/inventory'
import { formatDateTime } from '../../lib/labels'
import { MODE_LABEL } from './model'

export function TransferDetail({ transferId }: { transferId: string }) {
  const result = useStoreQuery(`transfer:${transferId}`, async (id) => (await getInventoryService()).getTransfer(id, transferId))
  return (
    <QueryBoundary result={result} what="la transferencia">
      {(transfer: StockTransfer) => (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-ap-muted">Fecha</dt>
              <dd className="text-ap-ink"><time dateTime={transfer.createdAt} className="tabular-nums">{formatDateTime(transfer.createdAt)}</time></dd>
            </div>
            <div>
              <dt className="text-xs text-ap-muted">Modo</dt>
              <dd className="text-ap-ink">{MODE_LABEL[transfer.mode]}</dd>
            </div>
            <div>
              <dt className="text-xs text-ap-muted">Unidades</dt>
              <dd className="ap-num text-ap-ink">{pluralize(transfer.totalUnits, 'unidad', 'unidades')}</dd>
            </div>
            <div>
              <dt className="text-xs text-ap-muted">Responsable</dt>
              <dd className="text-ap-ink">{actorLabel(transfer.actorName)}</dd>
            </div>
          </dl>
          {transfer.notes ? <p className="rounded-md border border-ap-line bg-ap-paper p-3 text-sm text-ap-ink">{transfer.notes}</p> : null}
          <div className="max-h-80 overflow-auto rounded-lg border border-ap-line" tabIndex={0} role="region" aria-label={`Productos movidos (${transfer.items.length})`}>
            <Table>
              <caption className="sr-only">Productos movidos y existencias resultantes</caption>
              <TableHeader className="sticky top-0">
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead numeric>Cantidad</TableHead>
                  <TableHead numeric>Quedó en {transfer.fromBranchName}</TableHead>
                  <TableHead numeric>Quedó en {transfer.toBranchName}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transfer.items.map((item) => (
                  <TableRow key={item.productId}>
                    <TableHead scope="row" className="h-auto border-b-ap-line bg-transparent py-3 text-sm font-medium whitespace-normal text-ap-ink">
                      {item.productName}
                    </TableHead>
                    <TableCell numeric className="font-semibold">{formatNumber(item.quantity)}</TableCell>
                    <TableCell numeric>{formatNumber(item.fromStock)}</TableCell>
                    <TableCell numeric>{formatNumber(item.toStock)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </QueryBoundary>
  )
}
