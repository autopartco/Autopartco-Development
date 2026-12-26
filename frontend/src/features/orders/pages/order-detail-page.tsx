import { Link, useParams } from 'react-router'
import { PackageSearchIcon, ImageOffIcon, StoreIcon } from 'lucide-react'
import { HelpHint } from '@/components/common/help-hint'
import { Container, PageIntro } from '@/components/common/page-header'
import { EmptyState, ErrorState } from '@/components/common/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatOrderDate } from '@/features/checkout/lib/labels'
import { ProductReviewAction, StoreReviewAction } from '@/features/reviews/components/order-review-actions'
import { ApiError } from '@/lib/api'
import { formatCOP } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { getOrdersService } from '../api/orders-service'
import { SaleTracking } from '../components/sale-tracking'
import { buyerOrderStatus, isUnpaidOrder, orderStatus, ordersPath } from '../lib/labels'
import { InvoiceDownload, ReceiptButton } from './order-detail-parts/order-actions'
import { Row } from './order-detail-parts/order-row'
import { UnpaidOrderNotice } from './order-detail-parts/unpaid-order-notice'

export default function OrderDetailPage() {
  const { id = '' } = useParams()
  // Prefijo `portal:` para que se descarte al cerrar sesión (ver RequireSession).
  const result = useAsync(`portal:buyer-order:${id}`, () => getOrdersService().then((service) => service.get(id)))
  const order = result.data

  if (result.status === 'error') {
    const notFound = result.error instanceof ApiError && result.error.status === 404
    return (
      <Container className="py-6 sm:py-8">
        <title>{notFound ? 'Pedido no encontrado | Autopartco' : 'Mis pedidos | Autopartco'}</title>
        {notFound ? (
          <EmptyState icon={<PackageSearchIcon />} title="No encontramos este pedido" description="Puede que el enlace esté incompleto o que el pedido no sea de tu cuenta.">
            <Button nativeButton={false} render={<Link to={ordersPath()} />}>
              Ver mis pedidos
            </Button>
          </EmptyState>
        ) : (
          <ErrorState title="No pudimos cargar este pedido" onRetry={result.retry} />
        )}
      </Container>
    )
  }

  if (!order || result.isStale) {
    return (
      <Container className="py-6 sm:py-8">
        <span className="sr-only" role="status">
          Cargando el pedido
        </span>
        <div className="flex flex-col gap-4" aria-hidden>
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-9 w-2/3 max-w-xl" />
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        </div>
      </Container>
    )
  }

  const status = buyerOrderStatus(order.status)
  const unpaid = isUnpaidOrder(order.status)
  return (
    <Container className="py-6 sm:py-8">
      <title>{`Pedido #${order.orderNumber} | Autopartco`}</title>
      <PageIntro
        crumbs={[{ label: 'Inicio', to: '/' }, { label: 'Mis pedidos', to: ordersPath() }, { label: `Pedido #${order.orderNumber}` }]}
        label={
          <>
            Realizado el <time dateTime={order.createdAt}>{formatOrderDate(order.createdAt)}</time>
          </>
        }
        title={`Pedido #${order.orderNumber}`}
      >
        <span className="inline-flex flex-wrap items-center gap-1">
          <Badge variant={status.tone} className="h-auto min-h-6 px-2 py-0.5 text-sm whitespace-normal">
            <span className="sr-only">Estado: </span>
            {status.label}
          </Badge>
          <HelpHint label="Ayuda: estado del pedido">Avance de tu compra en las tiendas. El cobro se muestra aparte, en la sección Pago.</HelpHint>
        </span>
      </PageIntro>

      {unpaid ? <UnpaidOrderNotice orderId={order.orderId} orderStatus={order.status} /> : null}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-4">
          <h2 className="text-block-title text-ap-ink">Tiendas y envíos</h2>
          <ul className="flex flex-col gap-10">
            {order.sales.map((sale) => {
              const saleStatus = orderStatus(sale.status)
              return (
                <li key={sale.saleId}>
                  <section aria-label={`${sale.storeName}, ${sale.branchName}`} className="flex flex-col">
                    <header className="flex flex-wrap items-start justify-between gap-2 border-b border-ap-graphite pb-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <StoreIcon className="mt-0.5 size-5 shrink-0 text-ap-muted" aria-hidden />
                        <div className="min-w-0">
                          <h3 className="font-semibold text-ap-ink">{sale.storeName}</h3>
                          <p className="text-sm text-ap-muted">{/^sucursal\b/i.test(sale.branchName) ? sale.branchName : `Sucursal ${sale.branchName}`}</p>
                        </div>
                      </div>
                      {unpaid ? null : (
                        <Badge variant={saleStatus.tone}>
                          <span className="sr-only">Estado de la venta: </span>
                          {saleStatus.label}
                        </Badge>
                      )}
                    </header>

                    <ul className="flex flex-col divide-y divide-ap-line">
                      {sale.items.map((item) => (
                        <li key={item.productId} className="flex gap-3 py-3">
                          <Link to={`/producto/${encodeURIComponent(item.productId)}`} className="shrink-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50" tabIndex={-1} aria-hidden>
                            {item.imageUrl ? (
                              <img src={item.imageUrl} alt="" width={56} height={56} loading="lazy" className="size-14 rounded-md border border-ap-line bg-ap-white object-contain" />
                            ) : (
                              <span className="grid size-14 place-items-center rounded-md border border-ap-line bg-ap-paper text-ap-muted">
                                <ImageOffIcon className="size-5" />
                              </span>
                            )}
                          </Link>
                          <div className="min-w-0 flex-1">
                            {item.partNumber ? <p className="ap-ref text-xs text-ap-muted">REF. {item.partNumber}</p> : null}
                            <p className="text-sm font-medium text-ap-ink">
                              <Link to={`/producto/${encodeURIComponent(item.productId)}`} className="hover:text-ap-red hover:underline">
                                {item.name}
                              </Link>
                            </p>
                            <p className="font-mono text-xs text-ap-muted tabular-nums">
                              {item.quantity} × {formatCOP(item.unitPrice)}
                            </p>
                            {sale.status === 'DELIVERED' ? (
                              <div className="mt-2 empty:hidden">
                                <ProductReviewAction orderId={order.orderId} orderNumber={order.orderNumber} productId={item.productId} productName={item.name} />
                              </div>
                            ) : null}
                          </div>
                          <p className="ap-price ap-num shrink-0 text-sm text-ap-ink">{formatCOP(item.lineTotal)}</p>
                        </li>
                      ))}
                    </ul>

                    <dl className="flex flex-col gap-1 border-t border-ap-line pt-3 text-sm">
                      <Row label="Subtotal" value={formatCOP(sale.subtotal)} />
                      <Row label="Envío" value={sale.shippingCost > 0 ? formatCOP(sale.shippingCost) : 'Sin costo'} />
                      <Row label="Total de esta tienda" value={formatCOP(sale.total)} strong />
                    </dl>

                    {sale.invoice ? (
                      <div className="mt-3 flex flex-col gap-1">
                        <InvoiceDownload orderId={order.orderId} saleId={sale.saleId} fileName={sale.invoice.fileName} />
                      </div>
                    ) : unpaid ? null : (
                      <p className="mt-3 text-xs text-ap-muted">La factura la emite el almacén; cuando la adjunte podrás descargarla aquí.</p>
                    )}

                    {sale.status === 'DELIVERED' ? (
                      <div className="mt-4 flex flex-col gap-1.5 border-t border-ap-line pt-4 empty:hidden">
                        <StoreReviewAction orderId={order.orderId} orderNumber={order.orderNumber} storeId={sale.storeId} storeName={sale.storeName} />
                      </div>
                    ) : null}

                    {unpaid ? null : (
                      <div className="mt-5 border-t border-ap-line pt-4">
                        <h4 className="ap-index mb-3">Seguimiento del envío</h4>
                        <SaleTracking shipment={sale.shipment} />
                      </div>
                    )}
                  </section>
                </li>
              )
            })}
          </ul>
        </div>

        <aside className="flex flex-col gap-5 rounded-xl border border-ap-line bg-ap-white p-5" aria-label="Pago y entrega">
          <section className="flex flex-col gap-3">
            <h2 className="flex items-center gap-1 text-block-title text-ap-ink">
              Pago
              <HelpHint label="Ayuda: estado del pago">Si el cobro de tu pedido está aprobado. Es distinto del estado del pedido.</HelpHint>
            </h2>
            <p className="ap-price text-2xl text-ap-ink">{formatCOP(order.total)}</p>
            <dl className="flex flex-col divide-y divide-ap-line border-y border-ap-line text-sm">
              <Row label="Subtotal" value={formatCOP(order.subtotal)} spaced />
              <Row label="Envío" value={order.shippingTotal > 0 ? formatCOP(order.shippingTotal) : 'Sin costo'} spaced />
              {order.payment ? (
                <>
                  <Row label="Método" value={order.payment.methodName} spaced />
                  <Row label="Fecha" value={formatOrderDate(order.payment.paidAt ?? order.createdAt)} spaced />
                  <Row label="Referencia" value={<span className="ap-ref break-all">{order.payment.reference}</span>} spaced />
                </>
              ) : (
                <Row label="Fecha" value={formatOrderDate(order.createdAt)} spaced />
              )}
            </dl>
          </section>

          {order.deliveryAddress ? (
            <section className="flex flex-col gap-2 border-t border-ap-line pt-5">
              <h2 className="text-block-title text-ap-ink">Entrega en</h2>
              <address className="text-sm not-italic text-ap-ink">
                {order.deliveryAddress.addressLine}
                {order.deliveryAddress.addressComplement ? `, ${order.deliveryAddress.addressComplement}` : ''}
                <br />
                {order.deliveryAddress.city}, {order.deliveryAddress.department}
                {order.deliveryAddress.postalCode ? ` · ${order.deliveryAddress.postalCode}` : ''}
              </address>
            </section>
          ) : null}

          {unpaid ? null : <ReceiptButton orderId={order.orderId} />}
          <Button variant="outline" nativeButton={false} render={<Link to={ordersPath()} />}>
            Volver a mis pedidos
          </Button>
        </aside>
      </div>
    </Container>
  )
}
