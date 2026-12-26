import type { PaymentIndicatorState } from '@/components/common/payment-status-indicator'
import type { OrderPaymentDto } from '../../api/types'
import { formatPaymentDeadline, type OrderPaymentKind } from '../../lib/order-payment'

export const INDICATOR: Record<OrderPaymentKind, PaymentIndicatorState> = {
  pending: 'pending',
  approved: 'approved',
  late: 'waiting',
  rejected: 'declined',
  voided: 'declined',
  expired: 'declined',
  closed: 'declined',
}

export interface StatusCopy {
  title: string
  description: string
  announce: string
}

export function copyOf(kind: OrderPaymentKind, payment: OrderPaymentDto, orderNumber: number | undefined, timedOut: boolean): StatusCopy {
  const deadline = formatPaymentDeadline(payment.expiresAt)
  switch (kind) {
    case 'approved':
      return {
        title: '¡Pago aprobado!',
        description: `Tu pedido${orderNumber ? ` #${orderNumber}` : ''} está confirmado. Los almacenes ya lo están preparando.`,
        announce: 'Pago aprobado.',
      }
    case 'late':
      return {
        title: 'Recibimos tu pago tarde',
        description: 'El pedido ya se había cancelado. Te contactaremos para devolverte el dinero.',
        announce: 'Pago recibido después de cancelar el pedido.',
      }
    case 'rejected':
      return {
        title: 'El pago fue rechazado',
        description: `No se hizo ningún cobro.${deadline ? ` Reservamos tus repuestos hasta las ${deadline}.` : ''}`,
        announce: 'Pago rechazado.',
      }
    case 'voided':
      return {
        title: 'El pago fue anulado',
        description: `No se hizo ningún cobro.${deadline ? ` Puedes intentarlo de nuevo antes de las ${deadline}.` : ''}`,
        announce: 'Pago anulado.',
      }
    case 'expired':
      return {
        title: 'Se venció el tiempo para pagar',
        description: 'No recibimos el pago a tiempo y liberamos los repuestos. Si ya pagaste, te contactaremos para devolverte el dinero.',
        announce: 'Se venció el tiempo para pagar.',
      }
    case 'closed':
      return {
        title: 'Este pedido se canceló',
        description: 'No recibimos el pago a tiempo y liberamos los repuestos. No se hizo ningún cobro.',
        announce: 'Pedido cancelado.',
      }
    case 'pending':
      return {
        title: 'Estamos confirmando tu pago',
        description: timedOut
          ? 'Wompi aún no confirma el pago. Con PSE o Nequi puede tardar unos minutos; no hace falta pagar de nuevo.'
          : 'Wompi aún no confirma el pago. Con PSE o Nequi puede tardar unos minutos.',
        announce: timedOut ? 'La confirmación del pago está tardando.' : 'Verificando el pago.',
      }
  }
}
