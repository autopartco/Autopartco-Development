import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { CalendarCheckIcon } from 'lucide-react'
import { EmptyState } from '@/components/common/states'
import { TextField } from '@/components/common/form-fields'
import type { BookingStatus } from '@/features/services/api/booking-types'
import { BOOKING_STATUSES, bogotaDayOf, bookingErrorMessage, bookingStatus, formatDayLong, isBookingStatus, todayInBogota } from '@/features/services/lib/booking'
import { ApiError } from '@/lib/api'
import { invalidateAsync } from '@/lib/use-async'
import { getStoreBookingsService, type BookingDecisionBody, type StoreBooking, type StoreBookingAction } from '../api/store-bookings-service'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { NoteDecisionDialog, ProposeDialog } from '../components/booking-decision-dialogs'
import { FilterBar } from '../components/filter-bar'
import { formatFilterDay } from '../lib/filter-day'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { PageHeader } from '@/components/common/workspace-header'
import { QueryBoundary } from '../components/query-boundary'
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/common/segmented'
import { ServerPager } from '@/components/common/server-pager'
import { usePortal } from '../context'
import { ALL_BRANCHES_PARAM, branchParamValue, useBranchSearchParam, useStoreQuery } from '../hooks'
import { BookingCard } from './bookings/booking-card'
import { ACTION_LABEL, DAY_SIZE, PAGE_SIZE, QUICK_COPY, type Dialog, type QuickAction } from './bookings/model'

/** `/portal/:storeId/citas`: bandeja de citas por estado, sucursal y fechas, con vista de día. */
export default function PortalBookingsPage() {
  const { storeId, can, activeBranches } = usePortal()
  const [params, setParams] = useSearchParams()
  const branchId = useBranchSearchParam()
  const dayView = params.get('vista') === 'dia'
  const day = params.get('dia') || todayInBogota()
  const rawStatus = params.get('estado')
  const status: BookingStatus | undefined = isBookingStatus(rawStatus) ? rawStatus : undefined
  const from = params.get('desde') ?? ''
  const to = params.get('hasta') ?? ''
  const page = Math.max(1, Number(params.get('pagina')) || 1)
  const canManage = can('BOOKING_MANAGE')
  const [dialog, setDialog] = useState<Dialog>()
  const [busyId, setBusyId] = useState<string>()
  const [quick, setQuick] = useState<{ action: StoreBookingAction; booking: StoreBooking }>()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const query = dayView
    ? { status, branchId: branchId || undefined, from: day, to: day, page: 1, size: DAY_SIZE }
    : { status, branchId: branchId || undefined, from: from || undefined, to: to || undefined, page, size: PAGE_SIZE }
  const result = useStoreQuery(`bookings:${JSON.stringify(query)}`, async (id) => (await getStoreBookingsService()).list(id, query))
  const pending = useStoreQuery('bookings:pending', async (id) => (await getStoreBookingsService()).list(id, { status: 'REQUESTED', page: 1, size: 1 }))
  const pendingCount = pending.data?.total ?? 0

  function update(changes: Record<string, string | undefined>, resetPage = true) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        if (resetPage) next.delete('pagina')
        return next
      },
      { replace: true },
    )
  }

  const refresh = () => invalidateAsync(`portal:${storeId}:bookings`)

  /** Devuelve el mensaje de error (el diálogo lo muestra) o `undefined` si se aplicó. */
  async function decide(booking: StoreBooking, action: StoreBookingAction, body: Omit<BookingDecisionBody, 'version'> = {}): Promise<string | undefined> {
    setBusyId(booking.id)
    try {
      await (await getStoreBookingsService()).decide(storeId, booking.id, action, { ...body, version: booking.version })
      refresh()
      toast.success(`${ACTION_LABEL[action]}: cita ${booking.code} actualizada.`)
      return undefined
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'BOOKING_VERSION_CONFLICT' || error.code === 'BOOKING_INVALID_TRANSITION')) {
        refresh()
        const message = 'La cita cambió mientras la revisabas. Ya cargamos su estado actual: revísala y vuelve a intentarlo.'
        toast.warning(message)
        return message
      }
      return bookingErrorMessage(error, 'No pudimos actualizar la cita. Inténtalo de nuevo.')
    } finally {
      setBusyId(undefined)
    }
  }

  async function onAction(booking: StoreBooking, action: StoreBookingAction) {
    if (action === 'reject' || action === 'cancel' || action === 'propose') {
      setDialog({ kind: action, booking })
      return
    }
    setQuick({ action, booking })
  }

  const quickCopy = quick ? QUICK_COPY[quick.action as QuickAction] : undefined

  const branchOptions = activeBranches.map((branch) => ({ value: branch.id, label: branch.name }))

  return (
    <>
      <title>Citas | Autopartco</title>
      <PageHeader
        title="Citas"
        help="Confirma, propone otra hora o rechaza con una nota para el comprador."
        actions={
          <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="Vista">
            <button type="button" aria-pressed={!dayView} className={segmentClass(!dayView)} onClick={() => update({ vista: undefined })}>
              Lista
            </button>
            <button type="button" aria-pressed={dayView} className={segmentClass(dayView)} onClick={() => update({ vista: 'dia' })}>
              Día
            </button>
          </div>
        }
      />
      <FilterBar
        label="Filtrar citas"
        className="mb-4"
        quick={{
          label: 'Estado',
          value: status ?? '',
          onChange: (value) => update({ estado: value || undefined }),
          options: [
            { value: '', label: 'Todas' },
            // Solo «Pendiente» tiene conteo en el cliente (consulta de pendientes del servidor).
            ...BOOKING_STATUSES.map((code) => ({ value: code, label: bookingStatus(code).label, count: code === 'REQUESTED' ? pendingCount : undefined })),
          ],
        }}
        more={
          activeBranches.length > 1
            ? [{ id: 'citas-sucursal', label: 'Sucursal', placeholder: 'Todas', value: branchId, onChange: (value) => update({ sucursal: branchParamValue(value) }), options: branchOptions }]
            : []
        }
        moreContent={
          dayView ? undefined : (
            <>
              <TextField id="citas-desde" type="date" label="Desde" value={from} max={to || undefined} onChange={(event) => update({ desde: event.target.value || undefined })} />
              <TextField id="citas-hasta" type="date" label="Hasta" value={to} min={from || undefined} onChange={(event) => update({ hasta: event.target.value || undefined })} />
            </>
          )
        }
        moreActive={
          dayView
            ? []
            : [
                ...(from ? [{ id: 'citas-desde', label: `Desde: ${formatFilterDay(from)}`, onRemove: () => update({ desde: undefined }) }] : []),
                ...(to ? [{ id: 'citas-hasta', label: `Hasta: ${formatFilterDay(to)}`, onRemove: () => update({ hasta: undefined }) }] : []),
              ]
        }
        onClearAll={() => setParams(new URLSearchParams(dayView ? { vista: 'dia', sucursal: ALL_BRANCHES_PARAM } : { sucursal: ALL_BRANCHES_PARAM }), { replace: true })}
        trailing={
          dayView ? (
            <TextField id="citas-dia" type="date" label="Día" value={day} onChange={(event) => update({ dia: event.target.value || undefined })} />
          ) : undefined
        }
      />
      <QueryBoundary result={result} what="tus citas" keepPrevious skeleton={<ListSkeleton rows={3} label="Cargando tus citas" />}>
        {(data) => {
          const items = dayView ? data.items.toSorted((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)) : data.items
          if (items.length === 0) {
            return (
              <EmptyState
                icon={<CalendarCheckIcon />}
                title={dayView ? `Sin citas el ${formatDayLong(day)}` : status || from || to || branchId ? 'Ninguna cita coincide' : 'Aún no tienes citas'}
                description={
                  status || from || to || branchId || dayView
                    ? 'Prueba con otro día, estado o sucursal.'
                    : 'Cuando un comprador pida cita para uno de tus servicios con agenda en línea, aparecerá aquí.'
                }
              />
            )
          }
          return (
            <div className="flex flex-col gap-4">
              {dayView ? (
                <h2 className="text-base font-semibold text-ap-ink">
                  {formatDayLong(bogotaDayOf(items[0]?.startsAt ?? '') || day)} · {items.length === 1 ? '1 cita' : `${items.length} citas`}
                </h2>
              ) : null}
              <ul className="flex flex-col gap-3" aria-label="Citas">
                {items.map((booking) => (
                  <BookingCard key={booking.id} booking={booking} canManage={canManage} busy={busyId === booking.id} now={now} onAction={(b, a) => void onAction(b, a)} />
                ))}
              </ul>
              {dayView ? null : (
                <ServerPager
                  page={data.page}
                  totalPages={data.totalPages}
                  total={data.total}
                  singular="cita"
                  plural="citas"
                  busy={result.status === 'loading'}
                  onPageChange={(next) => update({ pagina: next > 1 ? String(next) : undefined }, false)}
                />
              )}
            </div>
          )
        }}
      </QueryBoundary>
      <ConfirmDialog
        open={quick !== undefined}
        onOpenChange={(open) => !open && setQuick(undefined)}
        title={quick && quickCopy ? `${quickCopy.title} la cita ${quick.booking.code}?` : ''}
        description={quick && quickCopy ? `${quickCopy.description(quick.booking.buyer?.name)}` : ''}
        confirmLabel={quickCopy?.confirm ?? ''}
        loadingText="Guardando…"
        destructive={quick?.action === 'no-show'}
        errorMessage={(error) => (error instanceof Error ? error.message : 'No pudimos actualizar la cita. Inténtalo de nuevo.')}
        onConfirm={async () => {
          if (!quick) return
          const message = await decide(quick.booking, quick.action)
          if (message) throw new Error(message)
        }}
      />
      {dialog && dialog.kind !== 'propose' ? (
        <NoteDecisionDialog
          key={`${dialog.kind}-${dialog.booking.id}`}
          kind={dialog.kind}
          booking={dialog.booking}
          open
          onOpenChange={(open) => !open && setDialog(undefined)}
          onSubmit={({ note }) => decide(dialog.booking, dialog.kind, { note })}
        />
      ) : null}
      {dialog?.kind === 'propose' ? (
        <ProposeDialog
          key={`propose-${dialog.booking.id}`}
          booking={dialog.booking}
          open
          onOpenChange={(open) => !open && setDialog(undefined)}
          onSubmit={({ startsAt }) => decide(dialog.booking, 'propose', { startsAt })}
        />
      ) : null}
    </>
  )
}
