import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ArrowDownIcon, ArrowUpIcon, HistoryIcon, SearchXIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { TextField } from '@/components/common/form-fields'
import { EmptyState } from '@/components/common/states'
import { getInventoryService } from '../api/inventory-service'
import { getProductService } from '../api/product-service'
import type { StockMovement } from '../api/types'
import { FilterBar } from '../components/filter-bar'
import { formatFilterDay } from '../lib/filter-day'
import { InventoryTabs } from '../components/inventory-tabs'
import { PageHeader } from '@/components/common/workspace-header'
import { QueryBoundary } from '../components/query-boundary'
import { ServerPager } from '@/components/common/server-pager'
import { StatusBadge } from '@/components/common/status-badge'
import { branchParamValue, useActiveBranches, useBranchSearchParam, useStoreQuery } from '../hooks'
import { actorLabel, endOfDay, startOfDay, SYSTEM_REASONS } from '../lib/inventory'
import { formatShortDateTime } from '@/lib/format'

const PAGE_SIZE = 20
const RANGE_ERROR = 'La fecha final debe ser igual o posterior a la inicial.'

interface Filters {
  sucursal: string
  producto: string
  motivo: string
  desde: string
  hasta: string
}

function MovementsList({ filters, page, onPageChange, columnsMenuContainer }: { filters: Filters; page: number; onPageChange: (page: number) => void; columnsMenuContainer: HTMLElement | null }) {
  const key = JSON.stringify([filters, page])
  const result = useStoreQuery(`movements:${key}`, async (id) =>
    (await getInventoryService()).listMovements(id, {
      branchId: filters.sucursal || undefined,
      productId: filters.producto || undefined,
      reasonCode: filters.motivo || undefined,
      from: filters.desde ? startOfDay(filters.desde) : undefined,
      to: filters.hasta ? endOfDay(filters.hasta) : undefined,
      page,
      size: PAGE_SIZE,
    }),
  )
  const filtering = Object.values(filters).some(Boolean)

  const columns: DataColumn<StockMovement>[] = [
    {
      id: 'fecha',
      header: 'Fecha',
      rowHeader: true,
      cell: (row) => <time dateTime={row.occurredAt} className="whitespace-nowrap text-ap-ink tabular-nums">{formatShortDateTime(row.occurredAt)}</time>,
    },
    {
      id: 'producto',
      header: 'Producto',
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-ap-ink">{row.productName}</p>
          <p className="ap-ref text-ap-muted">{row.sku ?? 'Sin SKU'}</p>
        </div>
      ),
    },
    { id: 'sucursal', header: 'Sucursal', cell: (row) => row.branchName },
    {
      id: 'movimiento',
      header: 'Movimiento',
      cell: (row) =>
        row.movementType === 'IN' ? (
          <StatusBadge tone="success">
            <ArrowUpIcon className="size-3" aria-hidden />
            Entrada
          </StatusBadge>
        ) : (
          <StatusBadge tone="warning">
            <ArrowDownIcon className="size-3" aria-hidden />
            Salida
          </StatusBadge>
        ),
    },
    {
      id: 'cantidad',
      header: 'Cantidad',
      align: 'end',
      cell: (row) => <span className="ap-num font-semibold text-ap-ink">{row.movementType === 'IN' ? '+' : '−'}{row.quantity}</span>,
    },
    {
      id: 'existencias',
      defaultHidden: true,
      header: 'Existencias',
      align: 'end',
      cell: (row) => (
        <span className="ap-num whitespace-nowrap text-ap-muted">
          {row.previousStock} <span aria-label="pasa a">→</span> <strong className="font-semibold text-ap-ink">{row.newStock}</strong>
        </span>
      ),
    },
    {
      id: 'motivo',
      header: 'Motivo',
      cell: (row) => (
        <div className="min-w-0">
          <p>{row.reasonLabel}</p>
          {row.notes ? <p className="text-xs text-ap-muted">{row.notes}</p> : null}
        </div>
      ),
    },
    { id: 'responsable', header: 'Responsable', cell: (row) => actorLabel(row.actorName) },
  ]

  return (
    <QueryBoundary result={result} what="los movimientos" keepPrevious>
      {(data) =>
        data.items.length === 0 ? (
          <EmptyState
            icon={filtering ? <SearchXIcon /> : <HistoryIcon />}
            title={filtering ? 'Ningún movimiento coincide' : 'Aún no hay movimientos'}
            description={filtering ? 'Prueba con otro rango de fechas, otro producto o quita algún filtro.' : 'Cada ajuste, transferencia, importación y venta que cambie tus existencias quedará registrado aquí.'}
          />
        ) : (
          <div className="flex flex-col gap-4">
            <DataTable columnsStorageKey="ap:cols:portal-movimientos" caption="Movimientos de inventario, del más reciente al más antiguo" columns={columns} rows={data.items} getRowId={(row) => row.id} columnsMenuContainer={columnsMenuContainer} />
            <ServerPager page={data.page} totalPages={data.totalPages} total={data.total} singular="movimiento" plural="movimientos" onPageChange={onPageChange} busy={result.status === 'loading'} />
          </div>
        )
      }
    </QueryBoundary>
  )
}

/** `/portal/:storeId/inventario/movimientos`: historial de movimientos filtrable y paginado por el servidor. */
export default function PortalInventoryMovementsPage() {
  const [params, setParams] = useSearchParams()
  const { branches } = useActiveBranches()
  // Parte de la sucursal activa de la barra de contexto; el filtro de la pantalla puede cambiarla.
  const branchFilter = useBranchSearchParam()
  const products = useStoreQuery('products', async (id) => (await getProductService()).list(id))
  const reasons = useStoreQuery('inventory-reasons', async (id) => (await getInventoryService()).listReasons(id))

  const filters: Filters = {
    sucursal: branchFilter,
    producto: params.get('producto') ?? '',
    motivo: params.get('motivo') ?? '',
    desde: params.get('desde') ?? '',
    hasta: params.get('hasta') ?? '',
  }
  const [columnsSlot, setColumnsSlot] = useState<HTMLElement | null>(null)
  const page = Math.max(1, Number.parseInt(params.get('pagina') ?? '1', 10) || 1)
  const badRange = Boolean(filters.desde && filters.hasta && filters.desde > filters.hasta)

  function setParam(name: keyof Filters | 'pagina', value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        if (name !== 'pagina') next.delete('pagina')
        return next
      },
      { replace: true },
    )
  }

  const productOptions = useMemo(
    () =>
      [...new Map((products.data ?? []).map((row) => [row.id, row.name])).entries()]
        .map(([value, label]) => ({ value, label }))
        .toSorted((a, b) => a.label.localeCompare(b.label, 'es')),
    [products.data],
  )
  const reasonOptions = useMemo(() => {
    const all = [...(reasons.data ?? []).map(({ code, label }) => ({ value: code, label })), ...SYSTEM_REASONS.map(({ code, label }) => ({ value: code, label }))]
    return [...new Map(all.map((option) => [option.value, option])).values()]
  }, [reasons.data])
  const branchOptions = branches.map((branch) => ({ value: branch.id, label: branch.name }))

  return (
    <>
      <title>Movimientos de inventario | Autopartco</title>
      <PageHeader title="Movimientos" />
      <InventoryTabs />
      <div className="flex flex-col gap-5">
        <FilterBar
          label="Filtrar movimientos"
          more={[
            {
              id: 'mov-sucursal',
              label: 'Sucursal',
              placeholder: 'Todas',
              options: branchOptions,
              value: filters.sucursal,
              // La sucursal que viene de la barra de contexto no cuenta: «Limpiar filtros» vuelve a ella.
              active: params.has('sucursal'),
              onChange: (value) => setParam('sucursal', branchParamValue(value)),
            },
            { id: 'mov-producto', label: 'Producto', options: productOptions, value: filters.producto, onChange: (value) => setParam('producto', value) },
            { id: 'mov-motivo', label: 'Motivo', options: reasonOptions, value: filters.motivo, onChange: (value) => setParam('motivo', value) },
          ]}
          moreContent={
            <>
              <TextField id="mov-desde" type="date" label="Desde" value={filters.desde} max={filters.hasta || undefined} onChange={(event) => setParam('desde', event.target.value)} />
              <TextField
                id="mov-hasta"
                type="date"
                label="Hasta"
                value={filters.hasta}
                min={filters.desde || undefined}
                error={badRange ? RANGE_ERROR : undefined}
                onChange={(event) => setParam('hasta', event.target.value)}
              />
            </>
          }
          moreActive={[
            ...(filters.desde ? [{ id: 'mov-desde', label: `Desde: ${formatFilterDay(filters.desde)}`, onRemove: () => setParam('desde', '') }] : []),
            ...(filters.hasta ? [{ id: 'mov-hasta', label: `Hasta: ${formatFilterDay(filters.hasta)}`, onRemove: () => setParam('hasta', '') }] : []),
          ]}
          onClearAll={() => setParams({}, { replace: true })}
          trailing={<div ref={setColumnsSlot} />}
        />
        {badRange ? (
          <p role="alert" className="text-sm font-medium text-ap-danger">
            {RANGE_ERROR}
          </p>
        ) : (
          <MovementsList filters={filters} page={page} columnsMenuContainer={columnsSlot} onPageChange={(next) => setParam('pagina', next > 1 ? String(next) : '')} />
        )}
      </div>
    </>
  )
}
