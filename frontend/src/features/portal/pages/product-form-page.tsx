import { Link, useParams } from 'react-router'
import { PackageSearchIcon } from 'lucide-react'
import { EmptyState } from '@/components/common/states'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { StatusBadge } from '@/components/common/status-badge'
import { PageHeader } from '@/components/common/workspace-header'
import { Button } from '@/components/ui/button'
import { useAsync } from '@/lib/use-async'
import { getBranchService } from '../api/branch-service'
import { getProductService } from '../api/product-service'
import { QueryError } from '../components/query-boundary'
import { usePortal } from '../context'
import { useStoreQuery } from '../hooks'
import { EditHeaderActions } from './product-form/edit-header-actions'
import { ProductForm } from './product-form/product-form'

/** `/portal/:storeId/productos/nuevo` y `/productos/:productId`: asistente por secciones con un único envío final. */
export default function PortalProductFormPage() {
  const { productId } = useParams()
  const mode = productId ? 'edit' : 'create'
  const { storeId } = usePortal()
  const base = `/portal/${encodeURIComponent(storeId)}`

  const products = useStoreQuery('products', async (id) => (await getProductService()).list(id))
  const options = useAsync('portal:product-options', async () => (await getProductService()).options())
  const manufacturerQuery = useStoreQuery('manufacturers', async (id) => (await getProductService()).listManufacturers(id))
  const branchQuery = useStoreQuery('branches', async (id) => (await getBranchService()).list(id))

  const crumbs = [
    { label: 'Productos', to: `${base}/productos` },
    { label: mode === 'create' ? 'Nuevo producto' : 'Editar producto' },
  ]

  if (products.status === 'error') return <QueryError error={products.error} what="tus productos" onRetry={products.retry} />
  if (options.status === 'error') return <QueryError error={options.error} what="las opciones del catálogo" onRetry={options.retry} />
  if (manufacturerQuery.status === 'error') return <QueryError error={manufacturerQuery.error} what="los fabricantes" onRetry={manufacturerQuery.retry} />
  if (branchQuery.status === 'error') return <QueryError error={branchQuery.error} what="tus sucursales" onRetry={branchQuery.retry} />
  if (!products.data || !options.data || !manufacturerQuery.data || !branchQuery.data) {
    return <ListSkeleton rows={6} label="Cargando el formulario" />
  }

  const activeBranches = branchQuery.data.filter((branch) => branch.state === 'ACTIVE').map((branch) => ({ value: branch.id, label: branch.name }))
  const rows = productId ? products.data.filter((row) => row.id === productId) : []
  const product = rows[0]

  if (mode === 'edit' && !product) {
    return (
      <EmptyState icon={<PackageSearchIcon />} title="No encontramos ese producto" description="Puede que se haya eliminado o que no sea de este almacén.">
        <Button variant="outline" className="h-11 px-4" nativeButton={false} render={<Link to={`${base}/productos`} />}>
          Volver a productos
        </Button>
      </EmptyState>
    )
  }
  if (mode === 'create' && activeBranches.length === 0) {
    return (
      <EmptyState
        icon={<PackageSearchIcon />}
        title="Primero necesitas una sucursal activa"
        description="Cada producto se guarda en una sucursal con su precio y existencias. Crea o reactiva una sucursal y vuelve."
      >
        <Button className="h-11 px-4" nativeButton={false} render={<Link to={`${base}/sucursales`} />}>
          Ir a sucursales
        </Button>
      </EmptyState>
    )
  }

  const branchOptions = mode === 'edit' ? rows.map((row) => ({ value: row.branchId, label: row.branchName })) : activeBranches

  return (
    <>
      <title>{`${mode === 'create' ? 'Nuevo producto' : (product?.name ?? 'Producto')} | Autopartco`}</title>
      <PageHeader
        crumbs={crumbs}
        title={mode === 'create' ? 'Nuevo producto' : (product?.name ?? 'Producto')}
        help={mode === 'create' ? 'No se guarda nada hasta el final: allí eliges entre borrador o publicar.' : 'Nada cambia hasta que pulses un botón de guardar.'}
        meta={product ? (product.state === 'ACTIVE' ? <StatusBadge tone="success">Publicado</StatusBadge> : <StatusBadge>Sin publicar</StatusBadge>) : undefined}
        actions={product ? <EditHeaderActions product={product} rows={rows} /> : undefined}
      />
      {/* key: al cambiar de producto o de modo el formulario se reinicia con los datos nuevos. */}
      <ProductForm key={`${mode}:${productId ?? ''}`} mode={mode} rows={rows} options={options.data} manufacturers={manufacturerQuery.data} branches={branchOptions} storeBranches={activeBranches} />
    </>
  )
}
