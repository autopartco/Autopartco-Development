import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ClipboardListIcon, SearchXIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { formatCOP, formatShortDateTime } from '@/lib/format'
import { getOrderService } from '../api/order-service'
import type { OrderStatus, OrderSummary } from '../api/types'
import { FilterBar } from '../components/filter-bar'
import { ResultCount } from '@/components/common/search-field'
import { normalizeText } from '@/lib/fuzzy'
import { PageHeader } from '@/components/common/workspace-header'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { QueryBoundary } from '../components/query-boundary'
import { StatusBadge } from '@/components/common/status-badge'
import { usePortal } from '../context'
import { useStoreQuery } from '../hooks'
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE, paymentStatus, SHIPMENT_STATUS_LABEL } from '../lib/labels'

const STATUS_OPTIONS = (Object.keys(ORDER_STATUS_LABEL) as OrderStatus[])
  .filter((status) => status !== 'REJECTED')
  .map((status) => ({ value: status, label: ORDER_STATUS_LABEL[status] }))

function OrdersView({ rows }: { rows: OrderSummary[] }) {
  const { storeId } = usePortal()
  const base = `/portal/${encodeURIComponent(storeId)}`
  const [params, setParams] = useSearchParams()
  const estado = params.get('estado') ?? ''
  const q = params.get('q') ?? ''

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

  const filtered = useMemo(() => {
    const term = normalizeText(q).replace(/^#/, '')
    return rows.filter((row) => {
      if (estado && row.status !== estado) return false
      return !term || normalizeText(`${row.orderNumber} ${row.customerName ?? ''}`).includes(term)
    })
  }, [rows, estado, q])
  const pending = rows.filter((row) => row.status === 'PENDING').length
  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1)
    return counts
  }, [rows])
  const [columnsSlot, setColumnsSlot] = useState<HTMLElement | null>(null)

  const columns: DataColumn<OrderSummary>[] = [
    {
      id: 'numero',
      header: 'Pedido',
      rowHeader: true,
      sortValue: (row) => row.orderNumber,
      // `rowHref` envuelve esta celda en el enlace al detalle.
      cell: (row) => <span className="ap-ref">#{row.orderNumber}</span>,
    },
    { id: 'fecha', header: 'Fecha', sortValue: (row) => row.createdAt, cell: (row) => <time dateTime={row.createdAt} className="whitespace-nowrap text-ap-muted tabular-nums">{formatShortDateTime(row.createdAt)}</time> },
    { id: 'cliente', header: 'Cliente', sortValue: (row) => row.customerName ?? '', cell: (row) => row.customerName ?? 'Cliente sin nombre' },
    { id: 'items', defaultHidden: true, header: 'Unidades', align: 'end', sortValue: (row) => row.itemCount, cell: (row) => <span className="tabular-nums">{row.itemCount}</span> },
    { id: 'total', header: 'Total', align: 'end', sortValue: (row) => row.total, cell: (row) => <span className="ap-price">{formatCOP(row.total)}</span> },
    {
      id: 'estado',
      header: 'Estado',
      sortValue: (row) => ORDER_STATUS_LABEL[row.status],
      cell: (row) => <StatusBadge tone={ORDER_STATUS_TONE[row.status]}>{ORDER_STATUS_LABEL[row.status]}</StatusBadge>,
    },
    {
      id: 'pago',
      header: 'Pago',
      cell: (row) => {
        const payment = paymentStatus(row.paymentStatus)
        return <StatusBadge tone={payment.tone}>{payment.label}</StatusBadge>
      },
    },
    {
      id: 'envio',
      header: 'Envío',
      cell: (row) =>
        row.shipmentStatus && row.shipmentStatus in SHIPMENT_STATUS_LABEL
          ? SHIPMENT_STATUS_LABEL[row.shipmentStatus as keyof typeof SHIPMENT_STATUS_LABEL]
          : '—',
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      {pending > 0 ? (
        <p role="status" className="rounded-lg border border-ap-warning/30 bg-ap-warning-soft p-3 text-sm text-ap-ink">
          <strong className="font-semibold">{pending === 1 ? 'Tienes 1 pedido pendiente.' : `Tienes ${pending} pedidos pendientes.`}</strong> Confírmalos o cancélalos para que el cliente sepa qué pasa.
        </p>
      ) : null}
      <FilterBar
        label="Filtrar pedidos"
        search={{ label: 'Buscar', value: q, onChange: (value) => setFilter('q', value), placeholder: 'Número de pedido o cliente' }}
        quick={{
          label: 'Estado del pedido',
          value: estado,
          onChange: (value) => setFilter('estado', value),
          options: [{ value: '', label: 'Todos', count: rows.length }, ...STATUS_OPTIONS.map((option) => ({ ...option, count: statusCounts.get(option.value) ?? 0 }))],
        }}
        onClearAll={() => setParams({}, { replace: true })}
        trailing={<div ref={setColumnsSlot} />}
      />
      <ResultCount shown={filtered.length} total={rows.length} singular="pedido" plural="pedidos" />
      {filtered.length === 0 ? (
        <EmptyState icon={<SearchXIcon />} title="Ningún pedido coincide" description="Revisa el número o el nombre, o prueba con otro estado." className="py-8">
          <Button variant="outline" className="h-11 px-4" onClick={() => setParams({}, { replace: true })}>
            Quitar filtros
          </Button>
        </EmptyState>
      ) : (
        <DataTable
          caption="Pedidos recibidos por el almacén"
          columnsStorageKey="ap:cols:portal-pedidos"
          columnsMenuContainer={columnsSlot}
          columns={columns}
          rows={filtered}
          getRowId={(row) => row.saleId}
          defaultSort={{ columnId: 'fecha', direction: 'desc' }}
          pageSize={10}
          rowHref={(row) => `${base}/pedidos/${encodeURIComponent(row.saleId)}`}
        />
      )}
    </div>
  )
}

/** `/portal/:storeId/pedidos`: pedidos recibidos con filtro por estado. */
export default function PortalOrdersPage() {
  const { branchReady, branchName } = usePortal()
  return (
    <>
      <title>Pedidos | Autopartco</title>
      <PageHeader
        title="Pedidos"
        description={branchName ? `Sucursal: ${branchName}.` : undefined}
      />
      {/* Espera a conocer la sucursal activa para no mostrar antes los pedidos de todo el almacén. */}
      {branchReady ? <OrdersQuery /> : <ListSkeleton rows={5} label="Cargando tus pedidos" />}
    </>
  )
}

function OrdersQuery() {
  const { storeId, can, branchId } = usePortal()
  const orders = useStoreQuery(`orders:${branchId ?? 'all'}`, async (id) => (await getOrderService()).list(id, { branchId }))
  return (
    <>
      <QueryBoundary result={orders} what="tus pedidos">
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState
              icon={<ClipboardListIcon />}
              title="Todavía no has recibido pedidos"
              description="Cuando alguien compre uno de tus productos publicados, el pedido aparecerá aquí para que lo confirmes y lo envíes."
            >
              {can('PRODUCT_READ') ? (
                <Button variant="outline" className="h-11 px-4" nativeButton={false} render={<Link to={`/portal/${encodeURIComponent(storeId)}/productos`} />}>
                  Revisar mis publicaciones
                </Button>
              ) : null}
            </EmptyState>
          ) : (
            <OrdersView rows={rows} />
          )
        }
      </QueryBoundary>
    </>
  )
}
