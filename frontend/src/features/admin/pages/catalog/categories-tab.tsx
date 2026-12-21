import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { PencilIcon, PlusIcon, PowerOffIcon, SearchXIcon, TagsIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { ResultCount, SearchField } from '@/components/common/search-field'
import { normalizeText } from '@/lib/fuzzy'
import { getAdminOpsService } from '../../api/admin-ops-service'
import type { AdminCategory } from '../../api/ops-types'
import { AdminBoundary, RowActions } from '../../components/admin-kit'
import { reloadAdmin, useAdminCategories } from '../../hooks'
import { NameSheet } from './name-sheet'

const CODE_PATTERN = /^[A-Za-z0-9_-]+$/

export function CategoriesTab() {
  const categories = useAdminCategories()
  const [editing, setEditing] = useState<{ category?: AdminCategory }>()
  const [toDeactivate, setToDeactivate] = useState<AdminCategory>()
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const term = normalizeText(q)
    return (categories.data ?? []).filter((item) => !term || normalizeText(item.code).includes(term))
  }, [categories.data, q])

  const columns: DataColumn<AdminCategory>[] = [
    { id: 'codigo', header: 'Código', rowHeader: true, sortValue: (row) => row.code, cell: (row) => <span className="ap-ref font-semibold text-ap-ink">{row.code}</span> },
    { id: 'id', header: 'ID', className: 'hidden md:table-cell', cell: (row) => <span className="ap-ref text-ap-muted">{row.id}</span> },
    {
      id: 'acciones',
      header: 'Acciones',
      actions: true,
      align: 'end',
      cell: (row) => (
        <RowActions
          label={`Acciones para ${row.code}`}
          actions={[
            { label: 'Renombrar', icon: <PencilIcon aria-hidden />, onSelect: () => setEditing({ category: row }) },
            { label: 'Desactivar', icon: <PowerOffIcon aria-hidden />, destructive: true, onSelect: () => setToDeactivate(row) },
          ]}
        />
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <SearchField value={q} onChange={setQ} placeholder="Código de categoría" className="sm:max-w-sm sm:flex-1" />
        <Button className="h-11 px-4" onClick={() => setEditing({})}>
          <PlusIcon aria-hidden />
          Nueva categoría
        </Button>
      </div>
      <AdminBoundary result={categories} what="las categorías" keepPrevious>
        {(all) =>
          all.length === 0 ? (
            <EmptyState icon={<TagsIcon />} title="Aún no hay categorías" description="Las categorías ordenan el catálogo del marketplace." />
          ) : (
            <>
              <ResultCount shown={rows.length} total={all.length} singular="categoría" plural="categorías" />
              {rows.length === 0 ? (
                <EmptyState icon={<SearchXIcon />} title="Ninguna categoría coincide" description="Prueba con otro código." className="py-8" />
              ) : (
                <DataTable caption="Categorías del catálogo" columns={columns} rows={rows} getRowId={(row) => row.id} defaultSort={{ columnId: 'codigo', direction: 'asc' }} pageSize={25} />
              )}
            </>
          )
        }
      </AdminBoundary>
      {editing ? (
        <NameSheet
          title={editing.category ? `Renombrar ${editing.category.code}` : 'Nueva categoría'}
          description="El código identifica la categoría en filtros y promociones."
          label="Código"
          hint="Letras, números, guion o guion bajo. Se guarda en mayúsculas."
          initial={editing.category?.code ?? ''}
          submitLabel={editing.category ? 'Guardar' : 'Crear categoría'}
          what="la categoría"
          normalize={(value) => value.trim().toUpperCase()}
          validate={(value) => (!value ? 'Escribe el código.' : !CODE_PATTERN.test(value) ? 'Solo letras, números, guion y guion bajo, sin espacios.' : undefined)}
          onClose={() => setEditing(undefined)}
          onSave={async (code) => {
            const service = await getAdminOpsService()
            if (editing.category) await service.updateCategory(editing.category.id, code)
            else await service.createCategory(code)
            reloadAdmin('catalog:')
            toast.success(editing.category ? `Renombraste la categoría a ${code}.` : `Creaste la categoría ${code}.`)
          }}
        />
      ) : null}
      <ConfirmDialog
        open={toDeactivate !== undefined}
        onOpenChange={(next) => !next && setToDeactivate(undefined)}
        title={`¿Desactivar ${toDeactivate?.code ?? 'la categoría'}?`}
        description="Deja de ofrecerse al crear productos y en los filtros del marketplace. Los productos existentes la conservan."
        confirmLabel="Desactivar categoría"
        destructive
        onConfirm={async () => {
          if (!toDeactivate) return
          await (await getAdminOpsService()).deactivateCategory(toDeactivate.id)
          reloadAdmin('catalog:')
          toast.success(`Desactivaste ${toDeactivate.code}.`)
        }}
      />
    </div>
  )
}
