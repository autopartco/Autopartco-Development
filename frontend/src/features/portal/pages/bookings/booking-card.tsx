import { PhoneIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useVehicleFilterLabel } from '@/features/marketplace/hooks'
import { BookingStatusBadge } from '@/features/services/components/booking-status-badge'
import { formatBookingMoment, formatSlotTime } from '@/features/services/lib/booking'
import { formatCOP } from '@/lib/format'
import type { StoreBooking, StoreBookingAction } from '../../api/store-bookings-service'
import { ACTION_LABEL, actionsFor } from './model'

function Detail({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="ap-index">{term}</dt>
      <dd className="text-sm text-ap-ink">{children}</dd>
    </div>
  )
}

function VehicleText({ booking }: { booking: StoreBooking }) {
  const vehicle = booking.vehicle
  const label = useVehicleFilterLabel({ makeId: vehicle?.makeId, modelId: vehicle?.modelId })
  if (!vehicle) return <span className="text-ap-muted">No indicó vehículo</span>
  return <>{[label ?? 'Vehículo indicado', vehicle.year, vehicle.plate].filter(Boolean).join(' · ')}</>
}

interface BookingCardProps {
  booking: StoreBooking
  canManage: boolean
  busy: boolean
  /** Reloj de la pantalla (ms): «atendida» y «no asistió» solo después de la hora de la cita. */
  now: number
  onAction: (booking: StoreBooking, action: StoreBookingAction) => void
}

export function BookingCard({ booking, canManage, busy, now, onAction }: BookingCardProps) {
  const actions = canManage ? actionsFor(booking, now) : []
  const proposed = booking.status === 'PROPOSED' && booking.proposedStartsAt
  const promotion = booking.promotion ? [booking.promotion.name, booking.promotion.label].filter(Boolean).join(' · ') : ''
  return (
    <li className="flex flex-col gap-4 rounded-lg border border-ap-line-strong bg-ap-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-base font-semibold text-ap-ink">
            {formatBookingMoment(booking.startsAt)} <span className="font-normal text-ap-muted">· {formatSlotTime(booking.endsAt)}</span>
          </p>
          <p className="text-sm text-ap-ink">{booking.service.name}</p>
          <p className="ap-ref text-xs text-ap-muted">
            {booking.code} · {booking.branch.name}
          </p>
        </div>
        <BookingStatusBadge status={booking.status} />
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Detail term="Comprador">
          {booking.buyer?.name ?? 'Sin nombre'}
          {booking.buyer?.phone ? (
            <a href={`tel:${booking.buyer.phone}`} className="mt-0.5 flex min-h-11 w-fit items-center gap-1.5 font-medium underline-offset-4 hover:text-ap-red hover:underline sm:min-h-0">
              <PhoneIcon className="size-3.5" aria-hidden />
              {booking.buyer.phone}
            </a>
          ) : (
            <span className="block text-ap-muted">Teléfono no disponible en esta cita</span>
          )}
        </Detail>
        <Detail term="Vehículo">
          <VehicleText booking={booking} />
        </Detail>
        <Detail term="Precio cotizado">
          {booking.quotedPrice !== null ? <span className="ap-num">{formatCOP(booking.quotedPrice)}</span> : 'A cotizar'}
          {promotion ? <span className="block text-ap-muted">Promoción: {promotion}</span> : null}
        </Detail>
        {proposed ? <Detail term="Hora propuesta">{formatBookingMoment(booking.proposedStartsAt!)} · espera la respuesta del comprador</Detail> : null}
        {booking.buyerNote ? (
          <Detail term="Nota del comprador">
            <span className="whitespace-pre-line">{booking.buyerNote}</span>
          </Detail>
        ) : null}
        {booking.storeNote ? (
          <Detail term="Tu nota">
            <span className="whitespace-pre-line">{booking.storeNote}</span>
          </Detail>
        ) : null}
      </dl>
      {actions.length > 0 ? (
        <div className="flex flex-wrap gap-2 border-t border-ap-line pt-3">
          {actions.map((action, index) => (
            <Button
              key={action}
              variant={index === 0 ? 'default' : action === 'reject' || action === 'cancel' ? 'destructive' : 'outline'}
              className="h-11 px-4"
              disabled={busy}
              onClick={() => onAction(booking, action)}
            >
              {ACTION_LABEL[action]}
              <span className="sr-only"> {booking.code}</span>
            </Button>
          ))}
        </div>
      ) : null}
    </li>
  )
}
