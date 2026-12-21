import { Link } from 'react-router'
import { EyeIcon, EyeOffIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import type { DataColumn } from '@/components/common/data-table'
import { RowActions } from '@/components/common/row-actions'
import { StatusBadge, StockQuantity } from '@/components/common/status-badge'
import { Checkbox } from '@/components/ui/checkbox'
import { formatCOP } from '@/lib/format'
import type { ProductRow } from '../../api/types'
import { isLowStock, minStockOf } from '../../lib/product-bulk'
import { Thumb } from './product-thumb'

interface ProductColumnsOptions {
  base: string
  canBulk: boolean
  canPublish: boolean
  canDelete: boolean
  multipleBranches: boolean
  busyId: string | undefined
  selected: Set<string>
  toggle: (id: string, checked: boolean) => void
  onRetire: (row: ProductRow) => void
  onPublish: (row: ProductRow) => void
  onDelete: (row: ProductRow) => void
}

export function createProductColumns({ base, canBulk, canPublish, canDelete, multipleBranches, busyId, selected, toggle, onRetire, onPublish, onDelete }: ProductColumnsOptions): DataColumn<ProductRow>[] {
  return [
    ...(canBulk
      ? [
          {
            id: 'seleccion',
            header: 'Seleccionar',
            actions: true,
            className: 'w-12',
            cell: (row: ProductRow) => (
              <label className="inline-flex size-10 cursor-pointer items-center justify-center pointer-coarse:size-11">
                <Checkbox checked={selected.has(row.id)} onCheckedChange={(checked) => toggle(row.id, checked === true)} aria-label={`Seleccionar ${row.name}`} />
              </label>
            ),
          },
        ]
      : []),
    {
      id: 'producto',
      header: 'Producto',
      rowHeader: true,
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="flex items-center gap-3">
          <Thumb row={row} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Link to={`${base}/productos/${encodeURIComponent(row.id)}`} className="font-semibold text-ap-ink underline-offset-4 hover:underline">
                {row.name}
              </Link>
              {row.universal ? <StatusBadge tone="info">Universal</StatusBadge> : null}
            </div>
            {row.sku || row.partNumber ? (
              <p className="ap-ref font-normal text-ap-muted">{[row.sku ? `SKU ${row.sku}` : null, row.partNumber ? `REF. ${row.partNumber}` : null].filter(Boolean).join(' · ')}</p>
            ) : (
              <p className="text-xs font-normal text-ap-muted">Sin SKU ni referencia</p>
            )}
            {row.manufacturerName ? <p className="text-xs font-normal text-ap-muted">{row.manufacturerName}</p> : null}
          </div>
        </div>
      ),
    },
    ...(multipleBranches ? [{ id: 'sucursal', header: 'Sucursal', sortValue: (row: ProductRow) => row.branchName, cell: (row: ProductRow) => row.branchName }] : []),
    {
      id: 'precio',
      header: 'Precio',
      align: 'end',
      sortValue: (row) => row.effectivePrice,
      cell: (row) => (
        <div className="tabular-nums">
          <span className="ap-price text-ap-ink">{formatCOP(row.effectivePrice)}</span>
          {row.effectivePrice < row.price ? (
            <p className="text-xs text-ap-muted">
              <s>{formatCOP(row.price)}</s> · {row.appliedPromotionName ?? 'Promoción'}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'stock',
      header: 'Existencias',
      align: 'end',
      sortValue: (row) => row.quantity,
      cell: (row) => (
        <div className="flex flex-col items-end gap-0.5 @max-[40rem]:items-start">
          {row.quantity > 0 && isLowStock(row) ? (
            <span className="inline-flex items-center gap-2">
              <StatusBadge tone="warning">Bajo</StatusBadge>
              <span className="ap-num min-w-[3ch] font-semibold text-ap-ink">{row.quantity}</span>
            </span>
          ) : (
            <StockQuantity quantity={row.quantity} />
          )}
          {row.quantity > 0 && isLowStock(row) ? <span className="text-xs text-ap-muted">Mínimo {minStockOf(row)}</span> : null}
        </div>
      ),
    },
    {
      id: 'estado',
      header: 'Estado',
      sortValue: (row) => row.state,
      cell: (row) => (row.state === 'ACTIVE' ? <StatusBadge tone="success">Publicado</StatusBadge> : <StatusBadge>Sin publicar</StatusBadge>),
    },
    {
      id: 'acciones',
      header: 'Acciones',
      actions: true,
      align: 'end',
      cell: (row) => (
        <RowActions
          label={`Acciones para ${row.name}`}
          actions={[
            { label: 'Editar', icon: <PencilIcon aria-hidden />, href: `${base}/productos/${encodeURIComponent(row.id)}` },
            canPublish && {
              label: row.state === 'ACTIVE' ? 'Retirar del marketplace' : 'Publicar',
              icon: row.state === 'ACTIVE' ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />,
              disabled: busyId === row.id,
              onSelect: () => (row.state === 'ACTIVE' ? onRetire(row) : onPublish(row)),
            },
            canDelete && { label: 'Eliminar', icon: <Trash2Icon aria-hidden />, destructive: true, onSelect: () => onDelete(row) },
          ]}
        />
      ),
    },
  ]
}
