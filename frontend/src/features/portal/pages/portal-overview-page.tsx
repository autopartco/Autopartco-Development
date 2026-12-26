import { Link } from 'react-router'
import { PackageIcon, PlusIcon } from 'lucide-react'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { getDashboardService } from '../api/dashboard-service'
import type { Dashboard } from '../api/types'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { PageHeader } from '@/components/common/workspace-header'
import { QueryBoundary } from '../components/query-boundary'
import { QuestionsCard } from '../components/questions-card'
import { ReviewsCard } from '../components/reviews-card'
import { usePortal } from '../context'
import { usePortalBusinessType, useStoreQuery } from '../hooks'
import { requiresProducts } from '../lib/publish-checklist'
import { OpenAlerts } from './overview/open-alerts'
import { MonthSales } from './overview/month-sales'
import { PlanStatus } from './overview/plan-status'
import { TodayList } from './overview/today-list'

function DashboardView({ data }: { data: Dashboard }) {
  const { storeId, can } = usePortal()
  const businessType = usePortalBusinessType()
  const emptyCatalog = data.usage.products === 0 && requiresProducts(businessType)

  return (
    <div className="flex flex-col gap-6">
      {data.setupRequired ? (
        <p role="status" className="rounded-lg border border-ap-warning/30 bg-ap-warning-soft p-4 text-sm text-ap-ink">
          <strong className="font-semibold">Falta terminar la configuración del almacén.</strong> Abre el enlace que te enviamos al correo para completarla.
        </p>
      ) : null}

      {emptyCatalog ? (
        <EmptyState
          icon={<PackageIcon />}
          title="Carga tu primer repuesto"
          description="Los compradores solo ven lo que publiques. Empieza con un producto: nombre, precio, existencias y los vehículos en los que sirve."
        >
          {can('PRODUCT_CREATE') ? (
            <Button className="h-11 px-5" nativeButton={false} render={<Link to={`/portal/${encodeURIComponent(storeId)}/productos/nuevo`} />}>
              <PlusIcon aria-hidden />
              Agregar producto
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <TodayList data={data} />
          {can('STORE_READ') ? <OpenAlerts /> : null}
        </div>
        <aside aria-label="Contexto del almacén" className="flex flex-col gap-6">
          <MonthSales data={data} />
          {can('STORE_READ') ? <ReviewsCard /> : null}
          {can('STORE_READ') ? <QuestionsCard /> : null}
          <PlanStatus data={data} />
        </aside>
      </div>
    </div>
  )
}

/** `/portal/:storeId/inicio`: qué atender hoy (pedidos, existencias, alertas) y, al lado, el mes y el plan. */
export default function PortalOverviewPage() {
  const { store, can, storeId, branchReady } = usePortal()
  const name = store?.businessName

  return (
    <>
      <title>{`Inicio | ${name ?? 'Portal'} | Autopartco`}</title>
      <PageHeader
        title="Inicio"
        description={name ? `Almacén: ${name}.` : undefined}
        actions={
          can('PRODUCT_CREATE') ? (
            <Button className="h-11 px-4" nativeButton={false} render={<Link to={`/portal/${encodeURIComponent(storeId)}/productos/nuevo`} />}>
              <PlusIcon aria-hidden />
              Agregar producto
            </Button>
          ) : null
        }
      />
      {/* Se espera a conocer la sucursal activa para no pedir (y mostrar) primero las cifras de todo el almacén. */}
      {branchReady ? <DashboardQuery /> : <ListSkeleton rows={4} label="Cargando el resumen" />}
    </>
  )
}

/** Resumen de la sucursal activa (o de todo el almacén); la clave incluye la sucursal para no mezclar cifras. */
function DashboardQuery() {
  const { branchId } = usePortal()
  const dashboard = useStoreQuery(`dashboard:${branchId ?? 'all'}`, async (id) => (await getDashboardService()).dashboard(id, branchId))
  return (
    <QueryBoundary result={dashboard} what="el resumen del almacén" skeleton={<ListSkeleton rows={4} label="Cargando el resumen" />}>
      {(data) => <DashboardView data={data} />}
    </QueryBoundary>
  )
}
