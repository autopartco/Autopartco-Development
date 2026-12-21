import { useEffect, useRef, useState } from 'react'
import { setSession } from '@/features/auth/session-store'
import { ApiError } from '@/lib/api'
import { getCheckoutService } from '../../api/checkout-service'
import type { OrderPaymentDto } from '../../api/types'
import { isApiCode, isFinalPayment } from '../../lib/order-payment'

/** Polling del estado (§6): cada 3 s al principio, luego más espaciado, durante 60 s como máximo. */
const POLL_TIMEOUT_MS = 60_000
const pollDelay = (attempt: number) => (attempt < 5 ? 3_000 : Math.min(3_000 * 1.5 ** (attempt - 4), 8_000))
/** Errores seguidos de red o del servidor que se toleran antes de mostrar el error. */
const MAX_FAILURES = 3

export type Phase = 'checking' | 'settled' | 'timeout' | 'error' | 'notFound'

export interface PaymentState {
  round: number
  phase: Phase
  payment?: OrderPaymentDto
  error?: unknown
}

/** Sincroniza una vez por ronda (si hay `id` y no hubo 429) y luego consulta el `GET` hasta un estado final o 60 s. */
export function useOrderPayment(orderId: string, transactionId: string | undefined, round: number): PaymentState {
  const [state, setState] = useState<PaymentState>({ round, phase: 'checking' })
  const rateLimited = useRef(false)

  useEffect(() => {
    let active = true
    let timer: number | undefined
    const deadline = Date.now() + POLL_TIMEOUT_MS
    let attempt = 0
    let failures = 0

    const update = (patch: Partial<PaymentState>) => {
      if (!active) return
      setState((current) => ({ ...(current.round === round ? current : { phase: 'checking', payment: current.payment }), ...patch, round }))
    }
    /** `true` si el error termina el ciclo (pedido ajeno o sesión vencida). */
    const fatal = (error: unknown): boolean => {
      if (error instanceof ApiError && error.status === 401) {
        // RequireSession lleva a /ingresar y vuelve a esta misma ruta con sus parámetros.
        setSession(undefined)
        return true
      }
      if (isApiCode(error, 'ORDER_NOT_FOUND') || (error instanceof ApiError && error.status === 404 && error.code === undefined)) {
        update({ phase: 'notFound' })
        return true
      }
      return false
    }
    const received = (payment: OrderPaymentDto): boolean => {
      update({ payment, error: undefined })
      if (isFinalPayment(payment)) {
        update({ phase: 'settled' })
        return true
      }
      return false
    }

    async function poll() {
      try {
        const payment = await (await getCheckoutService()).paymentStatus(orderId)
        if (!active) return
        failures = 0
        if (received(payment)) return
      } catch (error) {
        if (!active || fatal(error)) return
        failures += 1
        if (failures >= MAX_FAILURES) {
          update({ phase: 'error', error })
          return
        }
      }
      const delay = pollDelay(attempt++)
      if (Date.now() + delay > deadline) {
        update({ phase: 'timeout' })
        return
      }
      timer = window.setTimeout(() => void poll(), delay)
    }

    async function start() {
      if (transactionId && !rateLimited.current) {
        try {
          const payment = await (await getCheckoutService()).syncPayment(orderId, transactionId)
          if (!active) return
          if (received(payment)) return
        } catch (error) {
          if (!active || fatal(error)) return
          // 429: se sigue solo con el GET. 404 de transacción, 409 de referencia, 400 o red: el GET dice el estado real.
          if (isApiCode(error, 'PAYMENT_SYNC_RATE_LIMITED')) rateLimited.current = true
        }
      }
      void poll()
    }

    void start()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [orderId, transactionId, round])

  return state.round === round ? state : { round, phase: 'checking', payment: state.payment }
}
