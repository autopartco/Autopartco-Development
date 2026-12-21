import { useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { ClipboardCheckIcon, RotateCwIcon, SearchXIcon } from 'lucide-react'
import { DataTable } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { pluralize } from '@/lib/format'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { ServerPager } from '@/components/common/server-pager'
import { StatusBadge } from '@/components/common/status-badge'
import { AdminBoundary, AdminPage } from '../components/admin-kit'
import { ApplicationSheet } from '../components/application-sheet'
import { TimelineScrubber } from '../components/timeline-scrubber'
import { useApplicationsList, usePendingApplications } from '../hooks'
import { timeOf } from '../lib/labels'
import { dayOffset, spanDays, type DayRange } from '../lib/timeline'
import { applicationColumns } from './applications/columns'
import { isStatusView, normalize, PAGE_SIZE, STATUS_VIEWS, type LegalFilter, type StatusView } from './applications/constants'
import { ApplicationsFilters } from './applications/filters-form'

/**
 * `/admin/solicitudes`: verificación de almacenes (§7.4). El estado se elige con un control segmentado (por
 * defecto, la cola pendiente) y el servidor pagina y ordena: pendientes más antiguas primero, revisadas por
 * fecha de revisión. La búsqueda y el tipo filtran la página cargada. La decisión solo vive en el panel.
 */
export default function AdminApplicationsPage() {
  const [params, setParams] = useSearchParams()
  const rawView = params.get('estado')
  const viewValue: StatusView = isStatusView(rawView) ? rawView : 'pendientes'
  const view = STATUS_VIEWS.find((option) => option.value === viewValue) ?? STATUS_VIEWS[0]
  const page = Math.max(1, Number(params.get('pagina')) || 1)
  const pendingView = view.status === 'PENDING_REVIEW'

  const list = useApplicationsList(view.status, page, PAGE_SIZE)
  // Cola completa: alimenta «Revisar la más antigua», el contador y la solicitud que llega desde el resumen.
  const pending = usePendingApplications()
  const location = useLocation()
  const [query, setQuery] = useState('')
  const [legal, setLegal] = useState<LegalFilter>('ALL')
  const [range, setRange] = useState<DayRange>({ from: 0, to: Number.POSITIVE_INFINITY })
  const [selectedId, setSelectedId] = useState<string | undefined>(() => {
    const state = location.state as { open?: unknown } | null
    return typeof state?.open === 'string' ? state.open : undefined
  })

  const items = useMemo(() => list.data?.items ?? [], [list.data])
  const { start, days } = spanDays(items)
  const from = Math.min(range.from, days)
  const to = Math.min(Math.max(range.to, from), days)
  const dateFiltered = pendingView && (from > 0 || to < days)
  const filtered = useMemo(() => {
    const needle = normalize(query.trim())
    return items.filter((item) => {
      if (legal !== 'ALL' && item.legalType !== legal) return false
      if (dateFiltered) {
        const offset = dayOffset(item.createdAt, start)
        if (offset < from || offset > to) return false
      }
      if (!needle) return true
      return [item.businessName, item.nit, item.businessEmail, item.applicantEmail ?? ''].some((field) => normalize(field).includes(needle))
    })
  }, [items, legal, query, dateFiltered, start, from, to])

  const selected = items.find((item) => item.applicationId === selectedId) ?? pending.data?.find((item) => item.applicationId === selectedId)
  const oldest = pending.data?.length ? [...pending.data].sort((a, b) => timeOf(a.createdAt) - timeOf(b.createdAt))[0] : undefined
  const activeFilters = [query.trim() !== '', legal !== 'ALL', dateFiltered].filter(Boolean).length

  function clearFilters() {
    setQuery('')
    setLegal('ALL')
    setRange({ from: 0, to: Number.POSITIVE_INFINITY })
  }

  function update(next: { estado?: StatusView; pagina?: number }) {
    const merged = new URLSearchParams(params)
    if (next.estado !== undefined) {
      if (next.estado === 'pendientes') merged.delete('estado')
      else merged.set('estado', next.estado)
      merged.delete('pagina')
      setRange({ from: 0, to: Number.POSITIVE_INFINITY })
    }
    if (next.pagina !== undefined) {
      if (next.pagina > 1) merged.set('pagina', String(next.pagina))
      else merged.delete('pagina')
    }
    setParams(merged, { replace: true })
  }

  const columns = applicationColumns(pendingView, setSelectedId)

  const pendingCount = pending.data?.length ?? 0

  return (
    <AdminPage
      title="Solicitudes de almacenes"
      help="Revisa los documentos antes de decidir si el almacén puede vender en Autopartco."
      meta={pendingCount > 0 ? <StatusBadge tone="warning">{pluralize(pendingCount, 'en revisión', 'en revisión')}</StatusBadge> : null}
      actions={
        oldest ? (
          <Button className="h-11 px-4" onClick={() => setSelectedId(oldest.applicationId)}>
            Revisar la más antigua
          </Button>
        ) : null
      }
    >
      <div className="flex flex-col gap-6">
        <ApplicationsFilters
          viewValue={viewValue}
          onViewChange={(estado) => update({ estado })}
          query={query}
          onQueryChange={setQuery}
          legal={legal}
          onLegalChange={setLegal}
        />

        <AdminBoundary result={list} what="las solicitudes de almacenes" keepPrevious skeleton={<ListSkeleton rows={5} label="Cargando solicitudes de almacenes" />}>
          {(data) =>
            data.total === 0 ? (
              <EmptyState
                icon={<ClipboardCheckIcon />}
                title={view.empty}
                description={
                  pendingView
                    ? 'Cuando un almacén envíe su solicitud, aparecerá aquí con sus documentos para que la verifiques.'
                    : view.status
                      ? 'Prueba con otro estado o revisa todas las solicitudes.'
                      : 'Cuando un almacén envíe su solicitud, aparecerá aquí.'
                }
              >
                {view.status ? (
                  <Button variant="outline" className="h-11 px-4" onClick={() => update({ estado: 'todas' })}>
                    Ver todas
                  </Button>
                ) : null}
                <Button variant="outline" className="h-11 px-4" onClick={list.retry}>
                  <RotateCwIcon aria-hidden />
                  Actualizar
                </Button>
              </EmptyState>
            ) : (
              <div className="flex flex-col gap-6">
                {pendingView ? (
                  <TimelineScrubber applications={items} range={{ from, to }} onRangeChange={setRange} selectedId={selectedId} onSelect={setSelectedId} />
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ap-line pt-4">
                  <p className="text-sm text-ap-muted" role="status">
                    <span className="ap-num font-semibold text-ap-ink">{filtered.length}</span> {filtered.length === 1 ? 'solicitud' : 'solicitudes'}
                    {activeFilters > 0 ? ` de ${items.length} en esta página · ${pluralize(activeFilters, 'filtro activo', 'filtros activos')}` : ' en esta página'}
                    {' · '}
                    {pendingView ? 'orden: la más antigua primero' : view.status ? 'orden: revisión más reciente primero' : 'orden: pendientes primero, luego por revisión'}
                  </p>
                  {activeFilters > 0 ? (
                    <Button variant="ghost" className="h-11 px-3 underline underline-offset-4" onClick={clearFilters}>
                      Quitar filtros
                    </Button>
                  ) : null}
                </div>

                {filtered.length === 0 ? (
                  <EmptyState icon={<SearchXIcon />} title="Ninguna solicitud coincide" description="Prueba con otra búsqueda u otro tipo de solicitante, o revisa todas las solicitudes.">
                    <Button variant="outline" className="h-11 px-4" onClick={clearFilters}>
                      Quitar filtros
                    </Button>
                    {view.status ? (
                      <Button
                        variant="outline"
                        className="h-11 px-4"
                        onClick={() => {
                          clearFilters()
                          update({ estado: 'todas' })
                        }}
                      >
                        Ver todas
                      </Button>
                    ) : null}
                  </EmptyState>
                ) : (
                  <DataTable
                    key={viewValue}
                    caption={view.caption}
                    columnsStorageKey="ap:cols:admin-solicitudes"
                    columns={columns}
                    rows={filtered}
                    getRowId={(row) => row.applicationId}
                    defaultSort={pendingView ? { columnId: 'date', direction: 'asc' } : undefined}
                  />
                )}

                {data.totalPages > 1 ? (
                  <ServerPager
                    page={data.page}
                    totalPages={data.totalPages}
                    total={data.total}
                    singular="solicitud"
                    plural="solicitudes"
                    busy={list.status === 'loading'}
                    onPageChange={(next) => update({ pagina: next })}
                  />
                ) : null}
              </div>
            )
          }
        </AdminBoundary>
      </div>
      <ApplicationSheet application={selected} onClose={() => setSelectedId(undefined)} />
    </AdminPage>
  )
}
