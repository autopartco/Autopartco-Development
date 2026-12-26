import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { formatCOP, formatNumber } from '@/lib/format'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/features/portal/lib/labels'
import { AdminPage } from '../components/admin-kit'
import { useAdminManufacturers, useAdminPlans, useAdminPromotions, usePendingApplications } from '../hooks'
import { useAdminAccess } from '../lib/access'
import { daysWaiting, waitingLabel, type ReviewItem } from './overview/helpers'
import { OldestApplications } from './overview/oldest-applications'
import { ReviewQueue } from './overview/review-queue'
import { SideList } from './overview/side-list'

/** `/admin/resumen`: qué espera revisión (solicitudes, fabricantes, planes) y, al lado, la oferta comercial vigente. */
export default function AdminOverviewPage() {
  const access = useAdminAccess()
  const canApplications = access.can('PLATFORM_APPLICATIONS_REVIEW')
  const canPlans = access.can('PLATFORM_PLANS_MANAGE')
  const canPromotions = access.can('PLATFORM_PROMOTIONS_MANAGE')
  const canCatalog = access.can('PLATFORM_CATALOG_MANAGE')
  const applications = usePendingApplications(canApplications)
  const plans = useAdminPlans(canPlans)
  const promotions = useAdminPromotions(canPromotions)
  const manufacturers = useAdminManufacturers(canCatalog)

  const pendingApplications = applications.data ?? []
  const oldestDays = pendingApplications.length > 0 ? Math.max(...pendingApplications.map((item) => daysWaiting(item.createdAt))) : 0
  const suggested = (manufacturers.data ?? []).filter((item) => !item.approved)
  const enabledPlans = (plans.data ?? []).filter((item) => item.enabled)
  const live = (promotions.data ?? []).filter((item) => item.currentlyActive)

  // Solo filas con algo por hacer; mientras carga o si falla, la fila se queda para mostrar ese estado.
  const candidates: (ReviewItem & { show: boolean })[] = [
    {
      key: 'applications',
      result: applications,
      what: 'las solicitudes de almacenes',
      count: pendingApplications.length,
      title: pendingApplications.length === 1 ? 'Solicitud de almacén por revisar' : 'Solicitudes de almacenes por revisar',
      detail: `Documentos por verificar antes de que el almacén pueda vender. La más antigua: ${waitingLabel(oldestDays).toLowerCase()}.`,
      tone: oldestDays >= 3 ? 'warning' : 'info',
      to: '/admin/solicitudes',
      cta: 'Revisar solicitudes',
      show: canApplications && (applications.data === undefined || pendingApplications.length > 0),
    },
    {
      key: 'manufacturers',
      result: manufacturers,
      what: 'los fabricantes',
      count: suggested.length,
      title: suggested.length === 1 ? 'Fabricante sugerido por aprobar' : 'Fabricantes sugeridos por aprobar',
      detail: 'Los propusieron almacenes al publicar repuestos. Apruébalos o desactívalos desde el catálogo.',
      tone: 'warning',
      to: '/admin/catalogo?vista=fabricantes',
      cta: 'Revisar fabricantes',
      show: canCatalog && (manufacturers.data === undefined || suggested.length > 0),
    },
    {
      key: 'plans',
      result: plans,
      what: 'los planes',
      title: 'Ningún plan está disponible',
      detail: 'Los almacenes nuevos no pueden elegir plan. Habilita o crea al menos uno.',
      tone: 'danger',
      to: '/admin/planes',
      cta: 'Ir a planes',
      show: canPlans && (plans.data === undefined || enabledPlans.length === 0),
    },
  ]
  const items = candidates.filter((item) => item.show)
  const settled = applications.data !== undefined && manufacturers.data !== undefined && plans.data !== undefined

  return (
    <AdminPage
      title="Resumen"
      actions={
        pendingApplications.length > 0 ? (
          <Button className="h-11 px-4" nativeButton={false} render={<Link to="/admin/solicitudes" />}>
            Revisar solicitudes
          </Button>
        ) : null
      }
    >
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <ReviewQueue items={items} settled={settled} />
          {canApplications ? <OldestApplications result={applications} /> : null}
        </div>
        <aside aria-label="Oferta comercial vigente" className="flex flex-col gap-6">
          {canPromotions ? (
          <SideList
            id="promos-titulo"
            title="Promociones vigentes"
            result={{ ...promotions, data: promotions.data ? live : undefined }}
            what="las promociones"
            empty="Ninguna promoción de plataforma está activa ahora."
            to="/admin/promociones"
            linkLabel="Gestionar promociones"
          >
            {(rows) => (
              <ul className="divide-y divide-ap-line border-y border-ap-line">
                {rows.slice(0, 5).map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ap-ink">{item.name}</span>
                      <span className="ap-ref text-ap-muted">Hasta {formatDate(item.endsAt)}</span>
                    </span>
                    <span className="ap-price shrink-0 text-sm text-ap-ink">
                      {item.discountType === 'PERCENTAGE' ? `${formatNumber(item.discountValue)} %` : formatCOP(item.discountValue)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SideList>
          ) : null}
          {canPlans ? (
          <SideList id="planes-titulo" title="Planes" result={plans} what="los planes" empty="Aún no hay planes creados." to="/admin/planes" linkLabel="Editar planes">
            {(rows) => (
              <ul className="divide-y divide-ap-line border-y border-ap-line">
                {rows.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-semibold text-ap-ink">{item.name}</span>
                      {!item.enabled ? <StatusBadge>Deshabilitado</StatusBadge> : null}
                    </span>
                    <span className="ap-num shrink-0 text-sm text-ap-ink">{item.monthlyPriceCop === 0 ? 'Gratis' : `${formatCOP(item.monthlyPriceCop)}/mes`}</span>
                  </li>
                ))}
              </ul>
            )}
          </SideList>
          ) : null}
        </aside>
      </div>
    </AdminPage>
  )
}
