import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Contrato de "Mis pedidos" (`docs/architecture/2026-10-14-mvp-marketplace-plan.md` §4.3).
 * Todo lo muestra el servidor: el cliente no calcula montos ni estados.
 */

export type BuyerOrderSummaryDto = Schemas['BuyerOrderSummary']

export type PageDto<T> = Omit<Schemas['PageResponseBuyerOrderSummary'], 'items'> & { items: T[] }

export type ShipmentEventDto = Schemas['BuyerOrderResponseShipmentEvent']

export type ShipmentDto = Schemas['BuyerOrderResponseShipment']

/** `SaleInvoice`: factura en PDF que adjuntó el almacén (se descarga por su endpoint). */
export type SaleInvoiceDto = Schemas['SaleInvoice']

/** Venta del detalle: la del checkout más el envío (`null` si aún no tiene) y la factura (`null` si no la adjuntó). */
export type BuyerOrderSaleDto = Schemas['BuyerOrderResponseSale']

export type BuyerOrderDetailDto = Schemas['BuyerOrderResponse']

export interface OrdersService {
  /** `true` con la fuente `mock`. */
  readonly simulated: boolean
  /** `page` desde 1; `size` de 1 a 50. */
  list(page: number, size: number): Promise<PageDto<BuyerOrderSummaryDto>>
  /** Lanza `ApiError` 404 `ORDER_NOT_FOUND` si no existe o es ajeno. */
  get(orderId: string): Promise<BuyerOrderDetailDto>
  /** Comprobante de compra en HTML (no es factura). */
  receipt(orderId: string): Promise<Blob>
  /** Factura en PDF que adjuntó el almacén; 404 `INVOICE_NOT_FOUND` si no hay. */
  invoice(orderId: string, saleId: string): Promise<Blob>
}
