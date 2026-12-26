import type { StoreBooking, StoreBookingAction } from '../../api/store-bookings-service'

export const PAGE_SIZE = 20
export const DAY_SIZE = 100

export type Dialog = { kind: 'reject' | 'cancel' | 'propose'; booking: StoreBooking }

/** Acciones que ofrece cada estado (espejo de `BookingRules`; el servidor valida la transición). */
export function actionsFor(booking: StoreBooking, now: number): StoreBookingAction[] {
  if (booking.status === 'REQUESTED') return Date.parse(booking.startsAt) > now ? ['confirm', 'propose', 'reject'] : ['propose', 'reject']
  if (booking.status === 'CONFIRMED') return Date.parse(booking.startsAt) <= now ? ['complete', 'no-show', 'cancel'] : ['cancel']
  return []
}

export const ACTION_LABEL: Record<StoreBookingAction, string> = {
  confirm: 'Confirmar',
  propose: 'Proponer otra hora',
  reject: 'Rechazar',
  cancel: 'Cancelar cita',
  complete: 'Marcar atendida',
  'no-show': 'No asistió',
}

export type QuickAction = 'confirm' | 'complete' | 'no-show'

/** Texto de la confirmación de las acciones que no piden nota. */
export const QUICK_COPY: Record<QuickAction, { title: string; confirm: string; description: (buyer?: string) => string }> = {
  confirm: {
    title: '¿Confirmar',
    confirm: 'Confirmar cita',
    description: (buyer) => `${buyer ?? 'El cliente'} recibirá un aviso de que su cita quedó confirmada y ese horario se reserva para él.`,
  },
  complete: {
    title: '¿Marcar como atendida',
    confirm: 'Marcar atendida',
    description: (buyer) => `Cerraremos la cita como atendida${buyer ? ` para ${buyer}` : ''}. No se puede deshacer.`,
  },
  'no-show': {
    title: '¿Marcar que no asistió a',
    confirm: 'Marcar no asistió',
    description: (buyer) => `Registraremos que ${buyer ?? 'el cliente'} no llegó a la cita y la cerraremos. No se puede deshacer.`,
  },
}
