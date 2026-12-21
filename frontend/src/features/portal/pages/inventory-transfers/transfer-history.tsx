import { useState } from 'react'
import { ArrowLeftRightIcon, ArrowRightIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatNumber, formatShortDateTime } from '@/lib/format'
import { ServerPager } from '@/components/common/server-pager'
import { StatusBadge } from '@/components/common/status-badge'
import { getInventoryService } from '../../api/inventory-service'
import type { StockTransferSummary } from '../../api/types'
import { FilterBar } from '../../components/filter-bar'
import { QueryBoundary } from '../../components/query-boundary'
import { usePortal } from '../../context'
import { useStoreQuery } from '../../hooks'
import { actorLabel } from '../../lib/inventory'
import { formatDateTime } from '../../lib/labels'
import { MODE_LABEL } from './model'
import { TransferDetail } from './transfer-detail'

export function TransferHistory({ branches }: { branches: { id: string; name: string }[] }) {
  const { branchId: activeBranchId } = usePortal()
  // Arranca con la sucursal activa de la barra de contexto; el selector del historial puede cambiarla.
  const [branchId, setBranchId] = useState(() => (activeBranchId && branches.some((branch) => branch.id === activeBranchId) ? activeBranchId : ''))
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState<string>()
  function changeBranch(value: string) {
    setBranchId(value)
    setPage(1)
  }
  const result = useStoreQuery(`transfers:${branchId}:${page}`, async (id) =>
    (await getInventoryService()).listTransfers(id, { branchId: branchId || undefined, page, size: 10 }),
  )

  const columns: DataColumn<StockTransferSummary>[] = [
    { id: 'fecha', header: 'Fecha', rowHeader: true, cell: (row) => <time dateTime={row.createdAt} className="whitespace-nowrap text-ap-ink tabular-nums">{formatShortDateTime(row.createdAt)}</time> },
    {
      id: 'ruta',
      header: 'Origen y destino',
      cell: (row) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {row.fromBranchName}
          <ArrowRightIcon className="size-3.5 text-ap-muted" aria-label="hacia" />
          {row.toBranchName}
        </span>
      ),
    },
    { id: 'modo', header: 'Qué se movió', cell: (row) => <StatusBadge tone={row.mode === 'ALL' ? 'info' : 'neutral'}>{MODE_LABEL[row.mode]}</StatusBadge> },
    { id: 'unidades', header: 'Unidades', align: 'end', cell: (row) => <span className="ap-num font-semibold text-ap-ink">{formatNumber(row.totalUnits)}</span> },
    { id: 'productos', header: 'Productos', align: 'end', cell: (row) => <span className="ap-num">{formatNumber(row.itemCount)}</span> },
    { id: 'responsable', header: 'Responsable', cell: (row) => actorLabel(row.actorName) },
    {
      id: 'detalle',
      header: 'Detalle',
      actions: true,
      align: 'end',
      cell: (row) => (
        <Button variant="outline" className="h-11 px-3" onClick={() => setOpenId(row.id)}>
          Ver detalle<span className="sr-only"> de la transferencia del {formatDateTime(row.createdAt)}</span>
        </Button>
      ),
    },
  ]

  return (
    <section aria-labelledby="historial-transferencias" className="flex flex-col gap-4">
      <h2 id="historial-transferencias" className="text-block-title text-ap-ink">
        Historial
      </h2>
      <FilterBar
        label="Filtrar historial de transferencias"
        quick={{
          label: 'Sucursal',
          value: branchId,
          onChange: changeBranch,
          options: [{ value: '', label: 'Todas' }, ...branches.map((branch) => ({ value: branch.id, label: branch.name }))],
        }}
        onClearAll={() => changeBranch('')}
      />
      <QueryBoundary result={result} what="las transferencias" keepPrevious>
        {(data) =>
          data.items.length === 0 ? (
            <EmptyState
              icon={<ArrowLeftRightIcon />}
              title={branchId ? 'Esa sucursal no tiene transferencias' : 'Aún no hay transferencias'}
              description="Cuando muevas inventario entre sucursales, cada transferencia aparecerá aquí con su detalle."
              className="py-8"
            />
          ) : (
            <div className="flex flex-col gap-4">
              <DataTable caption="Transferencias de inventario, de la más reciente a la más antigua" columns={columns} rows={data.items} getRowId={(row) => row.id} />
              <ServerPager page={data.page} totalPages={data.totalPages} total={data.total} singular="transferencia" plural="transferencias" onPageChange={setPage} busy={result.status === 'loading'} />
            </div>
          )
        }
      </QueryBoundary>
      <Dialog open={openId !== undefined} onOpenChange={(open) => !open && setOpenId(undefined)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Detalle de la transferencia</DialogTitle>
            <DialogDescription>Productos movidos y existencias que quedaron en cada sucursal.</DialogDescription>
          </DialogHeader>
          {openId ? <TransferDetail transferId={openId} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}
