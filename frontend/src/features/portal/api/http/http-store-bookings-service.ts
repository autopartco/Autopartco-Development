import type { StoreBookingPage, StoreBookingsService } from '../store-bookings-service'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

/** `storesuite/bookings/StoreBookingController`. */
export function createHttpStoreBookingsService(): StoreBookingsService {
  return {
    list(storeId, { status, branchId, from, to, page, size }) {
      const params = new URLSearchParams({ page: String(page), size: String(size) })
      if (status) params.set('status', status)
      if (branchId) params.set('branchId', branchId)
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      return authRequest<StoreBookingPage>(`${storePath(storeId, '/bookings')}?${params}`)
    },
    decide(storeId, bookingId, action, body) {
      return authRequest(storePath(storeId, `/bookings/${encodeURIComponent(bookingId)}/${action}`), { method: 'POST', body })
    },
  }
}
