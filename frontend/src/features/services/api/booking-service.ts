import type { BookingService } from './booking-types'

let bookingPromise: Promise<BookingService> | undefined

/** Implementación HTTP; la implementación se descarga bajo demanda. */
export function getBookingService(): Promise<BookingService> {
  bookingPromise ??=
    import('./http/http-booking-service').then((module) => module.createHttpBookingService())
  return bookingPromise
}
