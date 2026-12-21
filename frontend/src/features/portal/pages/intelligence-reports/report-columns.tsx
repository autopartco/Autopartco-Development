import type { DataColumn } from '@/components/common/data-table'
import { formatCOP, formatNumber } from '@/lib/format'
import type { BranchBreakdown, TopProduct } from '../../api/analytics-types'

export const BRANCH_COLUMNS: DataColumn<BranchBreakdown>[] = [
  { id: 'sucursal', header: 'Sucursal', rowHeader: true, sortValue: (row) => row.branchName, cell: (row) => row.branchName },
  { id: 'ingresos', header: 'Ingresos', align: 'end', sortValue: (row) => row.revenue, cell: (row) => formatCOP(row.revenue) },
  { id: 'pedidos', header: 'Pedidos', align: 'end', sortValue: (row) => row.orders, cell: (row) => formatNumber(row.orders) },
  { id: 'unidades', header: 'Unidades', align: 'end', sortValue: (row) => row.units, cell: (row) => formatNumber(row.units) },
]

export const PRODUCT_COLUMNS: DataColumn<TopProduct>[] = [
  {
    id: 'producto',
    header: 'Producto',
    rowHeader: true,
    sortValue: (row) => row.name,
    cell: (row) => (
      <div className="min-w-0">
        <p className="font-semibold text-ap-ink">{row.name}</p>
        <p className="ap-ref text-ap-muted">{row.sku ?? 'Sin SKU'}</p>
      </div>
    ),
  },
  { id: 'ingresos', header: 'Ingresos', align: 'end', sortValue: (row) => row.revenue, cell: (row) => formatCOP(row.revenue) },
  { id: 'unidades', header: 'Unidades', align: 'end', sortValue: (row) => row.units, cell: (row) => formatNumber(row.units) },
]
