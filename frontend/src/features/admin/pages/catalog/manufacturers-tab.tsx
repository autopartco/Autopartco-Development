import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CheckIcon, FactoryIcon, PencilIcon, PlusIcon, PowerOffIcon, SearchXIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { SelectField } from '@/components/common/form-controls'
import { ResultCount, SearchField } from '@/components/common/search-field'
import { StatusBadge } from '@/components/common/status-badge'
import { normalizeText } from '@/lib/fuzzy'
import { getAdminOpsService } from '../../api/admin-ops-service'
import type { AdminManufacturer } from '../../api/ops-types'
import { AdminBoundary, RowActions } from '../../components/admin-kit'
import { reloadAdmin, useAdminManufacturers } from '../../hooks'
import { NameSheet } from './name-sheet'

export function ManufacturersTab() {
  const manufacturers = useAdminManufacturers()
  const [editing, setEditing] = useState<{ manufacturer?: AdminManufacturer }>()
  const [toDeactivate, setToDeactivate] = useState<AdminManufacturer>()
  const [toApprove, setToApprove] = useState<AdminManufacturer>()
  const [q, setQ] = useState('')
  const [state, setState] = useState('')
  const rows = useMemo(() => {
    const term = normalizeText(q)
    return (manufacturers.data ?? []).filter(
      (item) => (!state || (state === 'PENDING' ? !item.approved : item.approved)) && (!term || normalizeText(item.name).includes(term)),
    )
  }, [manufacturers.data, q, state])

  async function approve(item: AdminManufacturer) {
    try {
      await (await getAdminOpsService()).updateManufacturer(item.id, { approved: true })
      reloadAdmin('catalog:')
      toast.success(`Aprobaste ${item.name}.`)
    } catch {
      toast.error(`No pudimos aprobar ${item.name}. Inténtalo de nuevo.`)
    }
  }

  const columns: DataColumn<AdminManufacturer>[] = [
    { id: 'nombre', header: 'Fabricante', rowHeader: true, sortValue: (row) => row.name, cell: (row) => <span className="font-semibold text-ap-ink">{row.name}</span> },
    {
      id: 'origen',
      header: 'Origen',
      className: 'hidden md:table-cell',
      cell: (row) =>
        row.suggestedByStoreId ? (
          <div className="min-w-0">
            <p className="text-sm text-ap-ink">Sugerido por almacén</p>
            <p className="ap-ref max-w-[16rem] truncate text-ap-muted" title={row.suggestedByStoreId}>
              {row.suggestedByStoreId}
            </p>
          </div>
        ) : (
          <span className="text-sm text-ap-ink">Catálogo oficial</span>
        ),
    },
    {
      id: 'estado',
      header: 'Estado',
      sortValue: (row) => (row.approved ? 1 : 0),
      cell: (row) => (row.approved ? <StatusBadge tone="success">Aprobado</StatusBadge> : <StatusBadge tone="warning">Por aprobar</StatusBadge>),
    },
    {
      id: 'acciones',
      header: 'Acciones',
      actions: true,
      align: 'end',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          {!row.approved ? (
            <Button variant="outline" className="h-11 px-3" aria-label={`Aprobar ${row.name}`} onClick={() => setToApprove(row)}>
              <CheckIcon aria-hidden />
              Aprobar
            </Button>
          ) : null}
          <RowActions
            label={`Acciones para ${row.name}`}
            actions={[
              { label: 'Renombrar', icon: <PencilIcon aria-hidden />, onSelect: () => setEditing({ manufacturer: row }) },
              { label: 'Desactivar', icon: <PowerOffIcon aria-hidden />, destructive: true, onSelect: () => setToDeactivate(row) },
            ]}
          />
        </div>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <form role="search" aria-label="Filtrar fabricantes" onSubmit={(event) => event.preventDefault()} className="grid flex-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:max-w-2xl">
          <SearchField value={q} onChange={setQ} placeholder="Nombre del fabricante" />
          <SelectField id="filtro-fabricante" label="Estado" placeholder="Todos" options={[{ value: 'PENDING', label: 'Por aprobar' }, { value: 'APPROVED', label: 'Aprobados' }]} value={state} onChange={(event) => setState(event.target.value)} />
        </form>
        <Button className="h-11 px-4" onClick={() => setEditing({})}>
          <PlusIcon aria-hidden />
          Nuevo fabricante
        </Button>
      </div>
      <AdminBoundary result={manufacturers} what="los fabricantes" keepPrevious>
        {(all) =>
          all.length === 0 ? (
            <EmptyState icon={<FactoryIcon />} title="Aún no hay fabricantes" description="Los almacenes eligen el fabricante de cada repuesto de esta lista." />
          ) : (
            <>
              <ResultCount shown={rows.length} total={all.length} singular="fabricante" plural="fabricantes" />
              {rows.length === 0 ? (
                <EmptyState icon={<SearchXIcon />} title="Ningún fabricante coincide" description="Prueba con otro nombre o estado." className="py-8" />
              ) : (
                <DataTable caption="Fabricantes del catálogo" columns={columns} rows={rows} getRowId={(row) => row.id} defaultSort={{ columnId: 'estado', direction: 'asc' }} pageSize={25} />
              )}
            </>
          )
        }
      </AdminBoundary>
      {editing ? (
        <NameSheet
          title={editing.manufacturer ? `Renombrar ${editing.manufacturer.name}` : 'Nuevo fabricante'}
          description="Los fabricantes creados aquí quedan aprobados para todos los almacenes."
          label="Nombre"
          initial={editing.manufacturer?.name ?? ''}
          submitLabel={editing.manufacturer ? 'Guardar' : 'Crear fabricante'}
          what="el fabricante"
          validate={(value) => (!value ? 'Escribe el nombre.' : undefined)}
          onClose={() => setEditing(undefined)}
          onSave={async (name) => {
            const service = await getAdminOpsService()
            if (editing.manufacturer) await service.updateManufacturer(editing.manufacturer.id, { name })
            else await service.createManufacturer(name)
            reloadAdmin('catalog:')
            toast.success(editing.manufacturer ? `Renombraste el fabricante a ${name}.` : `Creaste el fabricante ${name}.`)
          }}
        />
      ) : null}
      <ConfirmDialog
        open={toApprove !== undefined}
        onOpenChange={(next) => !next && setToApprove(undefined)}
        title={`¿Aprobar ${toApprove?.name ?? 'el fabricante'}?`}
        description="Pasa al catálogo oficial y todos los almacenes podrán elegirlo al crear productos."
        confirmLabel="Aprobar fabricante"
        loadingText="Aprobando…"
        onConfirm={async () => {
          if (toApprove) await approve(toApprove)
        }}
      />
      <ConfirmDialog
        open={toDeactivate !== undefined}
        onOpenChange={(next) => !next && setToDeactivate(undefined)}
        title={`¿Desactivar ${toDeactivate?.name ?? 'el fabricante'}?`}
        description="Deja de ofrecerse al crear productos. Los productos existentes lo conservan."
        confirmLabel="Desactivar fabricante"
        destructive
        onConfirm={async () => {
          if (!toDeactivate) return
          await (await getAdminOpsService()).deactivateManufacturer(toDeactivate.id)
          reloadAdmin('catalog:')
          toast.success(`Desactivaste ${toDeactivate.name}.`)
        }}
      />
    </div>
  )
}
