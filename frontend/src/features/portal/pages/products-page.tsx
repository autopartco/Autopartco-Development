import { useState } from 'react'
import { Link } from 'react-router'
import { PackageIcon, PlusIcon, SearchXIcon } from 'lucide-react'
import { DataTable } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ResultCount } from '@/components/common/search-field'
import { PageHeader } from '@/components/common/workspace-header'
import { getProductService } from '../api/product-service'
import type { ProductRow } from '../api/types'
import { FilterBar } from '../components/filter-bar'
import { QueryBoundary } from '../components/query-boundary'
import { UsageMeter } from '../components/usage-meter'
import { usePortal } from '../context'
import { branchParamValue, usePublishProduct, useStoreQuery } from '../hooks'
import { BulkActionsBar } from './products/bulk-actions-bar'
import { BulkOutcomeNotice } from './products/bulk-outcome-notice'
import { IMAGE_OPTIONS, STOCK_OPTIONS } from './products/model'
import { createProductColumns } from './products/product-columns'
import { ProductsDialogs } from './products/products-dialogs'
import { useProductBulk } from './products/use-product-bulk'
import { useProductFilters } from './products/use-product-filters'

function ProductsView({ rows }: { rows: ProductRow[] }) {
  const { storeId, subscription, invalidateStore } = usePortal()
  const base = `/portal/${encodeURIComponent(storeId)}`
  const { setPublished, busyId } = usePublishProduct()
  const [toDelete, setToDelete] = useState<ProductRow>()
  const [toRetire, setToRetire] = useState<ProductRow>()
  const { params, setParams, options, q, estado, stock, sucursal, categoria, fabricante, imagenes, setFilter, clearFilters, stateCounts, branches, manufacturers, categoryOptions, filtered } =
    useProductFilters(rows)
  const bulk = useProductBulk(rows, filtered)
  const { selected, canBulk, canPublish, canDelete, canUpdate, filteredIds, allFilteredSelected, someFilteredSelected, tooMany, tooManyToDelete, outcome, setOutcome, bulkBusy } = bulk

  const columns = createProductColumns({
    base,
    canBulk,
    canPublish,
    canDelete,
    multipleBranches: branches.length > 1,
    busyId,
    selected,
    toggle: bulk.toggle,
    onRetire: setToRetire,
    onPublish: (row) => void setPublished(row, true),
    onDelete: setToDelete,
  })

  const productsUsage = subscription?.usage.products
  const busy = bulkBusy !== undefined
  const count = bulk.selectedIds.length

  return (
    <div className="flex flex-col gap-5">
      {productsUsage && productsUsage.limit !== null && productsUsage.used / productsUsage.limit >= 0.8 ? (
        <UsageMeter capacity="PRODUCTS" used={productsUsage.used} limit={productsUsage.limit} upgradeTo={`${base}/plan`} className="max-w-md border-l-2 border-ap-warning py-1 pl-4" />
      ) : null}

      <FilterBar
        label="Filtrar productos"
        search={{ label: 'Buscar', value: q, onChange: (value) => setFilter('q', value), placeholder: 'Nombre, SKU o referencia' }}
        quick={{
          label: 'Estado',
          value: estado,
          onChange: (value) => setFilter('estado', value),
          options: [
            { value: '', label: 'Todos', count: rows.length },
            { value: 'publicados', label: 'Publicados', count: stateCounts.ACTIVE },
            { value: 'borradores', label: 'Sin publicar', count: stateCounts.INACTIVE },
          ],
        }}
        more={[
          { id: 'filtro-stock', label: 'Existencias', placeholder: 'Todas', options: STOCK_OPTIONS, value: stock, onChange: (value) => setFilter('stock', value) },
          ...(branches.length > 1
            ? [
                {
                  id: 'filtro-sucursal',
                  label: 'Sucursal',
                  placeholder: 'Todas',
                  options: branches.map(([value, label]) => ({ value, label })),
                  value: sucursal,
                  // La sucursal activa de la barra de contexto no cuenta como filtro elegido.
                  active: params.has('sucursal'),
                  onChange: (value: string) => setFilter('sucursal', branchParamValue(value)),
                },
              ]
            : []),
          {
            id: 'filtro-categoria',
            label: 'Categoría',
            placeholder: options.status === 'error' ? 'No disponible' : 'Todas',
            options: categoryOptions,
            value: categoria,
            disabled: options.status === 'error' && !categoria,
            onChange: (value) => setFilter('categoria', value),
          },
          { id: 'filtro-fabricante', label: 'Fabricante', options: manufacturers.map(([value, label]) => ({ value, label })), value: fabricante, onChange: (value) => setFilter('fabricante', value) },
          { id: 'filtro-imagenes', label: 'Imágenes', placeholder: 'Todas', options: IMAGE_OPTIONS, value: imagenes, onChange: (value) => setFilter('imagenes', value) },
        ]}
        onClearAll={clearFilters}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ResultCount shown={filtered.length} total={rows.length} singular="publicación" plural="publicaciones" />
        {canBulk && filtered.length > 0 ? (
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium">
            <Checkbox checked={allFilteredSelected} indeterminate={someFilteredSelected && !allFilteredSelected} onCheckedChange={(checked) => bulk.toggleFiltered(checked === true)} />
            Seleccionar los {filteredIds.length} {filteredIds.length === 1 ? 'producto filtrado' : 'productos filtrados'}
          </label>
        ) : null}
      </div>

      {canBulk && count > 0 ? (
        <BulkActionsBar
          count={count}
          busy={busy}
          bulkBusy={bulkBusy}
          tooMany={tooMany}
          tooManyToDelete={tooManyToDelete}
          canPublish={canPublish}
          canUpdate={canUpdate}
          canDelete={canDelete}
          onPublish={bulk.setBulkPublish}
          onPrice={() => bulk.setPriceOpen(true)}
          onDelete={() => bulk.setConfirmBulkDelete(true)}
          onClear={() => bulk.setSelected(new Set())}
        />
      ) : null}

      {outcome ? <BulkOutcomeNotice outcome={outcome} onDismiss={() => setOutcome(undefined)} /> : null}

      {filtered.length === 0 ? (
        <EmptyState icon={<SearchXIcon />} title="Ningún producto coincide con los filtros" description="Prueba con otra palabra o quita algún filtro." className="py-8">
          <Button variant="outline" className="h-11 px-4" onClick={() => setParams({}, { replace: true })}>
            Quitar filtros
          </Button>
        </EmptyState>
      ) : (
        <DataTable
          caption="Productos del almacén, una fila por producto y sucursal"
          columns={columns}
          rows={filtered}
          getRowId={(row) => `${row.id}:${row.branchId}`}
          defaultSort={{ columnId: 'producto', direction: 'asc' }}
          pageSize={10}
        />
      )}

      <ProductsDialogs
        storeId={storeId}
        count={count}
        branches={branches.map(([value, label]) => ({ value, label }))}
        invalidateStore={invalidateStore}
        toDelete={toDelete}
        setToDelete={setToDelete}
        toRetire={toRetire}
        setToRetire={setToRetire}
        setPublished={setPublished}
        bulkPublish={bulk.bulkPublish}
        setBulkPublish={bulk.setBulkPublish}
        publishSelected={bulk.publishSelected}
        confirmBulkDelete={bulk.confirmBulkDelete}
        setConfirmBulkDelete={bulk.setConfirmBulkDelete}
        runBulk={bulk.runBulk}
        priceOpen={bulk.priceOpen}
        setPriceOpen={bulk.setPriceOpen}
        adjustPrices={bulk.adjustPrices}
      />
    </div>
  )
}

/** `/portal/:storeId/productos`: tabla con filtros, orden y selección múltiple en el cliente, y acciones por fila o en lote. */
export default function PortalProductsPage() {
  const { storeId, can } = usePortal()
  const products = useStoreQuery('products', async (id) => (await getProductService()).list(id))
  const base = `/portal/${encodeURIComponent(storeId)}`

  return (
    <>
      <title>Productos | Autopartco</title>
      <PageHeader
        title="Productos"
        help="Publica un producto para que los compradores lo vean."
        actions={
          can('PRODUCT_CREATE') ? (
            <Button className="h-11 px-4" nativeButton={false} render={<Link to={`${base}/productos/nuevo`} />}>
              <PlusIcon aria-hidden />
              Agregar producto
            </Button>
          ) : null
        }
      />
      <QueryBoundary result={products} what="tus productos">
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState
              icon={<PackageIcon />}
              title="Aún no has cargado productos"
              description="Agrega tu primer repuesto con precio, existencias y los vehículos en los que sirve. Podrás publicarlo cuando esté listo."
            >
              {can('PRODUCT_CREATE') ? (
                <Button className="h-11 px-5" nativeButton={false} render={<Link to={`${base}/productos/nuevo`} />}>
                  <PlusIcon aria-hidden />
                  Agregar producto
                </Button>
              ) : null}
            </EmptyState>
          ) : (
            <ProductsView rows={rows} />
          )
        }
      </QueryBoundary>
    </>
  )
}
