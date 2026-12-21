import { PackageIcon, SearchXIcon, SlidersHorizontalIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { StockQuantity } from '@/components/common/status-badge'
import { Button } from '@/components/ui/button'
import { pluralize } from '@/lib/format'
import { getInventoryService } from '../../api/inventory-service'
import type { LowStockItem } from '../../api/types'
import { QueryBoundary } from '../../components/query-boundary'
import type { AdjustTarget } from '../../components/stock-adjust-dialog'
import { useStoreQuery } from '../../hooks'
import { MinStockEditor } from './min-stock-editor'
import { normalize } from './model'

export function LowStockView({ q, branchId, canEditMin, onAdjust }: { q: string; branchId: string; canEditMin: boolean; onAdjust?: (target: AdjustTarget) => void }) {
  const low = useStoreQuery('low-stock', async (id) => (await getInventoryService()).listLowStock(id))
  return (
    <QueryBoundary result={low} what="el stock bajo" keepPrevious>
      {(items) => {
        const term = normalize(q.trim())
        const shown = items.filter(
          (item) => (!branchId || item.branchId === branchId) && (!term || normalize(`${item.productName} ${item.sku ?? ''}`).includes(term)),
        )
        const columns: DataColumn<LowStockItem>[] = [
          {
            id: 'producto',
            header: 'Producto',
            rowHeader: true,
            sortValue: (item) => item.productName,
            cell: (item) => (
              <div className="min-w-0">
                <p className="font-semibold text-ap-ink">{item.productName}</p>
                <p className="ap-ref text-ap-muted">{item.sku ?? 'Sin SKU'}</p>
              </div>
            ),
          },
          { id: 'sucursal', header: 'Sucursal', sortValue: (item) => item.branchName, cell: (item) => item.branchName },
          { id: 'stock', header: 'Existencias', align: 'end', sortValue: (item) => item.stock, cell: (item) => <StockQuantity quantity={item.stock} /> },
          {
            id: 'minimo',
            header: 'Stock mínimo',
            align: 'end',
            cell: (item) => (canEditMin ? <MinStockEditor key={`${item.productId}:${item.branchId}:${item.minStock}`} item={item} /> : <span className="ap-num">{item.minStock}</span>),
          },
          ...(onAdjust
            ? [
                {
                  id: 'acciones',
                  header: 'Acciones',
                  actions: true,
                  align: 'end' as const,
                  cell: (item: LowStockItem) => (
                    <Button
                      variant="outline"
                      className="h-11 px-3"
                      onClick={() => onAdjust({ productId: item.productId, productName: item.productName, branchId: item.branchId, branchName: item.branchName, stock: item.stock })}
                    >
                      <SlidersHorizontalIcon aria-hidden />
                      Ajustar<span className="sr-only"> existencias de {item.productName} en {item.branchName}</span>
                    </Button>
                  ),
                },
              ]
            : []),
        ]
        if (items.length === 0) {
          return <EmptyState icon={<PackageIcon />} title="Nada por reponer" description="Ningún producto está en o por debajo de su stock mínimo." />
        }
        if (shown.length === 0) {
          return <EmptyState icon={<SearchXIcon />} title="Nada coincide con los filtros" description="Prueba con otra sucursal o con otro nombre." />
        }
        return (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-ap-muted">
              {pluralize(shown.length, 'publicación', 'publicaciones')} en o por debajo de su stock mínimo. Sin un mínimo propio se usa 3 unidades.
            </p>
            <DataTable
              caption="Productos con stock bajo por sucursal"
              columns={columns}
              rows={shown}
              getRowId={(item) => `${item.productId}:${item.branchId}`}
              defaultSort={{ columnId: 'stock', direction: 'asc' }}
              pageSize={10}
            />
          </div>
        )
      }}
    </QueryBoundary>
  )
}
