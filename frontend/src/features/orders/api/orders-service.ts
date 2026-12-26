import type { OrdersService } from './types'

let ordersPromise: Promise<OrdersService> | undefined

/** Implementación HTTP; la implementación se descarga bajo demanda. */
export function getOrdersService(): Promise<OrdersService> {
  ordersPromise ??=
    import('./http/http-orders-service').then((module) => module.createHttpOrdersService())
  return ordersPromise
}
