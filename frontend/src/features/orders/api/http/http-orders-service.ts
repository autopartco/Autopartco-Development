import type { BuyerOrderDetailDto, BuyerOrderSummaryDto, OrdersService, PageDto } from '../types'
import { authRequest, authBlob } from '@/lib/auth-request'

/** `MyOrdersController`: pedidos, detalle, comprobante y factura (solo del titular de la sesión). */
export function createHttpOrdersService(): OrdersService {
  return {
    simulated: false,
    async list(page, size) {
      return authRequest<PageDto<BuyerOrderSummaryDto>>(`/me/orders?page=${page}&size=${size}`)
    },
    async get(orderId) {
      return authRequest<BuyerOrderDetailDto>(`/me/orders/${encodeURIComponent(orderId)}`)
    },
    async receipt(orderId) {
      return authBlob(`/me/orders/${encodeURIComponent(orderId)}/receipt`)
    },
    async invoice(orderId, saleId) {
      return authBlob(`/me/orders/${encodeURIComponent(orderId)}/sales/${encodeURIComponent(saleId)}/invoice`)
    },
  }
}
