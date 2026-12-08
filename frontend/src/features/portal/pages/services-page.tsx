import { useState } from 'react'
import { toast } from 'sonner'
import { PencilIcon, PlusIcon, PowerOffIcon, WrenchIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { RowActions } from '@/components/common/row-actions'
import { Button } from '@/components/ui/button'
import { serviceCategoryLabel } from '@/features/services/lib/categories'
import { formatCOP } from '@/lib/format'
import { getStoreServicesService, type StoreServiceItem } from '../api/store-services-service'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { PageHeader } from '@/components/common/workspace-header'
import { QueryBoundary } from '../components/query-boundary'
import { ServiceSheet } from '../components/service-sheet'
import { StatusBadge } from '@/components/common/status-badge'
import { usePortal } from '../context'
import { focusMain, useActiveBranches, useStoreQuery } from '../hooks'

function ServicesView({ services, onCreate }: { services: StoreServiceItem[]; onCreate: () => void }) {
  const { storeId, can, invalidateStore } = usePortal()
  const { branches, known } = useActiveBranches()
  const editable = can('SERVICE_MANAGE')
  const [editingId, setEditingId] = useState<string>()
  const [toDeactivate, setToDeactivate] = useState<StoreServiceItem>()
  const editing = services.find((service) => service.id === editingId)

  const columns: DataColumn<StoreServiceItem>[] = [
    {
      id: 'nombre',
      header: 'Servicio',
      rowHeader: true,
      sortValue: (row) => row.name,
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold text-ap-ink">{row.name}</span>
          <span className="text-xs text-ap-muted">{serviceCategoryLabel(row.category)}</span>
        </span>
      ),
    },
    {
      id: 'precio',
      header: 'Precio desde',
      align: 'end',
      sortValue: (row) => row.priceFrom ?? -1,
      cell: (row) => (row.priceFrom != null ? <span className="ap-num">{formatCOP(row.priceFrom)}</span> : <span className="text-ap-muted">A cotizar</span>),
    },
    {
      id: 'agenda',
      header: 'Agenda en línea',
      sortValue: (row) => (row.bookingEnabled ? 1 : 0),
      cell: (row) => (row.bookingEnabled ? <StatusBadge tone="success">Activa · franjas de {row.slotMinutes} min</StatusBadge> : <StatusBadge>Desactivada</StatusBadge>),
    },
    {
      id: 'sucursales',
      header: 'Sucursales',
      align: 'end',
      sortValue: (row) => row.branchIds.length,
      cell: (row) => <span className="ap-num">{row.branchIds.length}</span>,
    },
    {
      id: 'estado',
      header: 'Estado',
      sortValue: (row) => (row.active ? 1 : 0),
      cell: (row) => (row.active ? <StatusBadge tone="success">Publicado</StatusBadge> : <StatusBadge>Desactivado</StatusBadge>),
    },
    ...(editable
      ? [
          {
            id: 'acciones',
            header: 'Acciones',
            actions: true,
            align: 'end' as const,
            cell: (row: StoreServiceItem) => (
              <RowActions
                label={`Acciones para ${row.name}`}
                actions={[
                  { label: 'Editar', icon: <PencilIcon aria-hidden />, onSelect: () => setEditingId(row.id) },
                  row.active && { label: 'Desactivar', icon: <PowerOffIcon aria-hidden />, destructive: true, onSelect: () => setToDeactivate(row) },
                ]}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <div className="flex flex-col gap-5">
      {services.length === 0 ? (
        <EmptyState icon={<WrenchIcon />} title="Aún no tienes servicios" description="Publica el primero para que los compradores lo encuentren y puedan pedir cita.">
          {editable ? (
            <Button className="h-11 px-5" onClick={onCreate}>
              <PlusIcon aria-hidden />
              Agregar servicio
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <DataTable caption="Servicios del almacén" columns={columns} rows={services} getRowId={(row) => row.id} defaultSort={{ columnId: 'nombre', direction: 'asc' }} pageSize={10} />
      )}
      <ServiceSheet open={editing !== undefined} onOpenChange={(open) => !open && setEditingId(undefined)} service={editing} branches={branches} branchesKnown={known} />
      <ConfirmDialog
        open={toDeactivate !== undefined}
        onOpenChange={(open) => !open && setToDeactivate(undefined)}
        title={`¿Desactivar ${toDeactivate?.name ?? 'el servicio'}?`}
        description="Dejará de aparecer en el marketplace y no recibirá citas nuevas. Las citas ya pedidas se conservan."
        confirmLabel="Desactivar servicio"
        destructive
        onConfirm={async () => {
          if (!toDeactivate) return
          await (await getStoreServicesService()).deactivate(storeId, toDeactivate.id)
          invalidateStore()
          toast.success(`Desactivaste ${toDeactivate.name}.`)
          focusMain()
        }}
      />
    </div>
  )
}

/** `/portal/:storeId/servicios`: servicios del almacén con imagen, agenda en línea, franja y sucursales. */
export default function PortalServicesPage() {
  const { can } = usePortal()
  const services = useStoreQuery('services', async (id) => (await getStoreServicesService()).list(id))
  const { branches, known } = useActiveBranches()
  const [creating, setCreating] = useState(false)

  return (
    <>
      <title>Servicios | Autopartco</title>
      <PageHeader
        title="Servicios"
        actions={
          can('SERVICE_MANAGE') ? (
            <Button className="h-11 px-4" onClick={() => setCreating(true)}>
              <PlusIcon aria-hidden />
              Agregar servicio
            </Button>
          ) : null
        }
      />
      <QueryBoundary result={services} what="tus servicios">
        {(rows) => <ServicesView services={rows} onCreate={() => setCreating(true)} />}
      </QueryBoundary>
      <ServiceSheet open={creating} onOpenChange={setCreating} service={undefined} branches={branches} branchesKnown={known} />
    </>
  )
}
