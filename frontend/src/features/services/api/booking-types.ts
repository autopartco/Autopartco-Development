import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Contrato de la agenda del comprador (`core/booking/*`, `BuyerBookingController`, `ServiceAvailabilityController`).
 * Las fechas llegan con zona (ISO-8601) y se muestran siempre en hora de Bogotá; el servidor decide estado y precio.
 */

export type BookingStatus =
  | 'REQUESTED'
  | 'PROPOSED'
  | 'CONFIRMED'
  | 'CANCELLED_BY_BUYER'
  | 'REJECTED'
  | 'CANCELLED_BY_STORE'
  | 'COMPLETED'
  | 'NO_SHOW'
  | 'EXPIRED'

/** `startsAt`: ISO-8601 con zona. `busy`: ya hay una cita confirmada que se cruza (orientativo, el almacén decide). */
export type AvailabilitySlot = Schemas['AvailabilitySlot']

/** `date`: `YYYY-MM-DD` (día en Bogotá). */
export type AvailabilityDay = Schemas['AvailabilityDay']

export type Availability = Schemas['Availability']

export interface AvailabilityQuery {
  serviceId: string
  branchId: string
  /** `YYYY-MM-DD`. */
  from: string
  /** De 1 a 14. */
  days: number
}

/** `plate` viene `null` en una cita cancelada, rechazada o vencida. */
export type BookingVehicle = Schemas['BookingVehicle']

export type BookingRequestBody = Schemas['BookingRequest']

/**
 * `proposedStartsAt` solo con estado `PROPOSED`. `promotion.label` es el texto del descuento (p. ej. `-15%`).
 * Si el servicio o la sucursal ya no existen, name/category/address/city/department de las refs pueden salir null
 * aunque el esquema los declare obligatorios.
 */
export type Booking = Schemas['Booking']

export type BookingPage = Schemas['PageResponseBooking']

export interface BookingService {
  /** `true` con la fuente `mock`. */
  readonly simulated: boolean
  /** Público: no exige sesión. 400 `BRANCH_NOT_IN_SERVICE` / `BOOKING_DISABLED`. */
  availability(query: AvailabilityQuery): Promise<Availability>
  /** 201. Errores: 400 `BOOKING_SLOT_INVALID`, `BRANCH_NOT_IN_SERVICE`, `BOOKING_DISABLED`, `CONTACT_PHONE_REQUIRED`; 429 `BOOKING_LIMIT_REACHED`. */
  create(body: BookingRequestBody): Promise<Booking>
  /** `page` desde 1; `status` opcional. */
  list(query: { status?: BookingStatus; page: number; size: number }): Promise<BookingPage>
  /** 404 `BOOKING_NOT_FOUND` si no existe o es ajena. */
  get(bookingId: string): Promise<Booking>
  /** 409 `BOOKING_INVALID_TRANSITION` si ya no aplica. */
  acceptProposal(bookingId: string): Promise<Booking>
  cancel(bookingId: string, reason?: string): Promise<Booking>
}
