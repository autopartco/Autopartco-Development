import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { HistoryIcon, SearchXIcon, SlidersHorizontalIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { ResultCount } from '@/components/common/search-field'
import { StockQuantity } from '@/components/common/status-badge'
import { Button } from '@/components/ui/button'
import type { ProductRow } from '../../api/types'
import { FilterBar } from '../../components/filter-bar'
import { StockAdjustDialog, type AdjustTarget } from '../../components/stock-adjust-dialog'
import { usePortal } from '../../context'
import { branchParamValue, useBranchSearchParam } from '../../hooks'
import { isLowStock } from '../../lib/product-bulk'
import { LowStockView } from './low-stock-view'
import { matchesStock, normalize, rowKey } from './model'

export function InventoryView({ rows }: { rows: ProductRow[] }) {
  const { storeId, can } = usePortal()
  const base = `/portal/${encodeURIComponent(storeId)}`
  const [params, setParams] = useSearchParams()
  const [adjusting, setAdjusting] = useState<AdjustTarget>()
  const canAdjust = can('INVENTORY_ADJUST')

  const q = params.get('q') ?? ''
  const stock = params.get('stock') ?? ''
  // Parte de la sucursal activa de la barra de contexto; el selector de abajo puede cambiarla.
  const sucursal = useBranchSearchParam()
  // `?stock=bajo` (enlaces anteriores, paleta de comandos) abre la vista de stock bajo.
  const lowView = params.get('vista') === 'bajo' || stock === 'bajo'

  function setFilter(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        return next
      },
      { replace: true },
    )
  }

  /** Chips de existencias: «Stock bajo» abre la vista de stock bajo (`?vista=bajo`); el resto filtra `?stock=`. */
  function setStockView(value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('stock')
        next.delete('vista')
        if (value === 'bajo') next.set('vista', 'bajo')
        else if (value) next.set('stock', value)
        return next
      },
      { replace: true },
    )
  }

  function clearFilters() {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        // Sin `sucursal` vuelve a la sucursal activa de la barra de contexto.
        for (const name of ['q', 'stock', 'vista', 'sucursal']) next.delete(name)
        return next
      },
      { replace: true },
    )
  }

  const branches = useMemo(() => [...new Map(rows.map((row) => [row.branchId, row.branchName])).entries()], [rows])
  const filtered = useMemo(() => {
    const term = normalize(q.trim())
    return rows.filter((row) => {
      if (term && !normalize(`${row.name} ${row.sku ?? ''} ${row.partNumber ?? ''}`).includes(term)) return false
      if (sucursal && row.branchId !== sucursal) return false
      return matchesStock(row, stock)
    })
  }, [rows, q, stock, sucursal])

  const totals = useMemo(() => ({ out: rows.filter((row) => row.quantity <= 0).length, low: rows.filter((row) => isLowStock(row)).length }), [rows])

  const columns: DataColumn<ProductRow>[] = [
    {
      id: 'producto',
      header: 'Producto',
      rowHeader: true,
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="min-w-0">
          <Link to={`${base}/productos/${encodeURIComponent(row.id)}`} className="font-semibold text-ap-ink underline-offset-4 hover:underline">
            {row.name}
          </Link>
          <p className="ap-ref text-ap-muted">{row.sku ?? row.partNumber ?? 'Sin SKU'}</p>
        </div>
      ),
    },
    { id: 'sucursal', header: 'Sucursal', sortValue: (row) => row.branchName, cell: (row) => row.branchName },
    { id: 'stock', header: 'Existencias', align: 'end', sortValue: (row) => row.quantity, cell: (row) => <StockQuantity quantity={row.quantity} /> },
    {
      id: 'acciones',
      header: 'Acciones',
      actions: true,
      align: 'end',
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-2">
          {canAdjust ? (
            <Button
              variant="outline"
              className="h-11 px-3"
              onClick={() => setAdjusting({ productId: row.id, productName: row.name, branchId: row.branchId, branchName: row.branchName, stock: row.quantity })}
            >
              <SlidersHorizontalIcon aria-hidden />
              Ajustar<span className="sr-only"> existencias de {row.name} en {row.branchName}</span>
            </Button>
          ) : null}
          <Button
            variant="ghost"
            className="h-11 px-3"
            nativeButton={false}
            render={<Link to={`${base}/inventario/movimientos?producto=${encodeURIComponent(row.id)}&sucursal=${encodeURIComponent(row.branchId)}`} />}
          >
            <HistoryIcon aria-hidden />
            Historial<span className="sr-only"> de {row.name} en {row.branchName}</span>
          </Button>
        </div>
      ),
    },
  ]

  const filtering = Boolean(q || stock || params.has('sucursal'))

  return (
    <div className="flex flex-col gap-5">
      <FilterBar
        label="Filtrar inventario"
        search={{ label: 'Buscar', value: q, onChange: (value) => setFilter('q', value), placeholder: 'Nombre, SKU o referencia' }}
        quick={{
          label: 'Existencias',
          value: lowView ? 'bajo' : stock,
          onChange: setStockView,
          options: [
            { value: '', label: 'Todas', count: rows.length },
            { value: 'bajo', label: 'Stock bajo', count: totals.low },
            { value: 'agotado', label: 'Agotados', count: totals.out },
            { value: 'disponible', label: 'Con existencias', count: rows.length - totals.out },
          ],
        }}
        more={[
          {
            id: 'inv-sucursal',
            label: 'Sucursal',
            placeholder: 'Todas',
            options: branches.map(([value, label]) => ({ value, label })),
            value: sucursal,
            // La sucursal activa de la barra de contexto no cuenta como filtro elegido.
            active: params.has('sucursal'),
            onChange: (value) => setFilter('sucursal', branchParamValue(value)),
          },
        ]}
        onClearAll={clearFilters}
      />

      {lowView ? (
        <LowStockView q={q} branchId={sucursal} canEditMin={can('PRODUCT_UPDATE')} onAdjust={canAdjust ? setAdjusting : undefined} />
      ) : (
        <>
          <ResultCount shown={filtered.length} total={rows.length} singular="publicación" plural="publicaciones" />
          {filtered.length === 0 ? (
            <EmptyState icon={<SearchXIcon />} title="Nada coincide con los filtros" description="Prueba con otra sucursal o quita el filtro de existencias.">
              {filtering ? (
                <Button variant="outline" className="h-11 px-4" onClick={() => setParams({}, { replace: true })}>
                  Quitar filtros
                </Button>
              ) : null}
            </EmptyState>
          ) : (
            <DataTable caption="Existencias por sucursal y producto" columns={columns} rows={filtered} getRowId={rowKey} defaultSort={{ columnId: 'stock', direction: 'asc' }} pageSize={10} />
          )}
        </>
      )}

      <StockAdjustDialog target={adjusting} onOpenChange={(open) => !open && setAdjusting(undefined)} />
    </div>
  )
}
