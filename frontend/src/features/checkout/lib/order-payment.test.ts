import { afterEach, describe, expect, it } from 'vitest'
import type { OrderPaymentDto } from '../api/types'
import {
  clearPendingOrderPayment,
  isFinalPayment,
  isSafeCheckoutUrl,
  loadPendingOrderPayment,
  orderPaymentKind,
  safeTransactionId,
  savePendingOrderPayment,
} from './order-payment'

const payment = (overrides: Partial<OrderPaymentDto>): OrderPaymentDto =>
  ({ status: 'PENDING', orderStatus: 'PENDING_PAYMENT', checkoutUrl: null, ...overrides }) as OrderPaymentDto

describe('isSafeCheckoutUrl', () => {
  it('solo permite Wompi por https y el propio sitio', () => {
    expect(isSafeCheckoutUrl('https://checkout.wompi.co/p/?x=1')).toBe(true)
    expect(isSafeCheckoutUrl('https://wompi.co/')).toBe(true)
    expect(isSafeCheckoutUrl(`${window.location.origin}/portal/pago/resultado`)).toBe(true)
  })

  it.each(['http://checkout.wompi.co/', 'https://wompi.co.evil.example/', 'https://evilwompi.co/', 'javascript:alert(1)', '', null])(
    'rechaza %s',
    (value) => {
      expect(isSafeCheckoutUrl(value)).toBe(false)
    },
  )
})

describe('safeTransactionId', () => {
  it('acepta el formato del contrato y recorta espacios', () => {
    expect(safeTransactionId(' 1234-abc ')).toBe('1234-abc')
  })

  it('rechaza caracteres fuera del formato', () => {
    expect(safeTransactionId('12;drop')).toBeUndefined()
    expect(safeTransactionId(null)).toBeUndefined()
  })
})

describe('estado del pago', () => {
  it('APPROVED y EXPIRED son finales; REJECTED solo sin enlace de reintento', () => {
    expect(isFinalPayment(payment({ status: 'APPROVED' }))).toBe(true)
    expect(isFinalPayment(payment({ status: 'EXPIRED' }))).toBe(true)
    expect(isFinalPayment(payment({ status: 'REJECTED', checkoutUrl: 'https://checkout.wompi.co/p/' }))).toBe(false)
    expect(isFinalPayment(payment({ status: 'REJECTED' }))).toBe(true)
    expect(isFinalPayment(payment({ status: 'PENDING' }))).toBe(false)
  })

  it('un pago aprobado sobre un pedido cancelado se muestra como tardío', () => {
    expect(orderPaymentKind(payment({ status: 'APPROVED', orderStatus: 'CANCELLED' }))).toBe('late')
    expect(orderPaymentKind(payment({ status: 'APPROVED' }))).toBe('approved')
    expect(orderPaymentKind(payment({ status: 'CANCELLED' }))).toBe('voided')
    expect(orderPaymentKind(payment({ status: 'PENDING', orderStatus: 'CANCELLED' }))).toBe('closed')
  })
})

describe('pedido pendiente en sessionStorage', () => {
  afterEach(() => window.sessionStorage.clear())

  it('guarda, lee y limpia por pedido', () => {
    savePendingOrderPayment({ orderId: 'o1', orderNumber: 7, reference: 'ref-7', lines: [] })
    expect(loadPendingOrderPayment('o1')).toEqual({ orderId: 'o1', orderNumber: 7, reference: 'ref-7', lines: [] })
    clearPendingOrderPayment('o1')
    expect(loadPendingOrderPayment('o1')).toBeUndefined()
  })

  it('ignora entradas corruptas o de otro pedido', () => {
    window.sessionStorage.setItem('autopartco.order-payment.o2', '{not json')
    window.sessionStorage.setItem('autopartco.order-payment.o3', JSON.stringify({ orderId: 'otro', orderNumber: 1, reference: 'r' }))
    expect(loadPendingOrderPayment('o2')).toBeUndefined()
    expect(loadPendingOrderPayment('o3')).toBeUndefined()
  })
})
