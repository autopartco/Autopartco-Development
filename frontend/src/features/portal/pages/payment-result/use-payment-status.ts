import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@/lib/api'
import { invalidateAsync } from '@/lib/use-async'
import { clearPendingCheckout, type PendingCheckout } from '@/lib/pending-checkout'
import { getSubscriptionService } from '../../api/subscription-service'
import type { SubscriptionPayment } from '../../api/types'
import { FAILED_STATUSES, isCode, type FailedStatus, type Phase } from './model'

/** Cada 3 s al principio y luego más espaciado, durante 60 s como máximo (§6). */
const POLL_TIMEOUT_MS = 60_000
const pollDelay = (attempt: number) => (attempt < 5 ? 3_000 : Math.min(3_000 * 1.5 ** (attempt - 4), 8_000))
/** Errores seguidos de red o del servidor que se toleran antes de mostrar el error. */
const MAX_FAILURES = 3

/**
 * Con `id` de Wompi, sincroniza una vez por ronda (`POST …/payments/{reference}/sync`; tras un 429 ya
 * no); luego consulta `GET …/payments/{reference}` hasta un estado final o 60 s (`payments-wompi.md` §5 y §6).
 * El estado lo decide el servidor, nunca la redirección.
 */
export function usePaymentStatus(checkout: PendingCheckout, transactionId: string | undefined, round: number): Phase {
  // El resultado se guarda con su ronda: al pedir "Volver a verificar" se ve "verificando" de inmediato.
  const [result, setResult] = useState<{ round: number; phase: Phase }>()
  const rateLimited = useRef(false)

  useEffect(() => {
    let active = true
    let timer: number | undefined
    const deadline = Date.now() + POLL_TIMEOUT_MS
    let attempt = 0
    let failures = 0
    const settle = (phase: Phase) => {
      if (active) setResult({ round, phase })
    }
    /** `true` si el pago ya es final y no hay que seguir consultando. */
    const apply = (payment: SubscriptionPayment): boolean => {
      if (payment.status === 'APPROVED') {
        clearPendingCheckout()
        // La suscripción y los almacenes cambiaron: las pantallas del portal recargan al volver.
        invalidateAsync(`portal:${checkout.storeId}:`)
        invalidateAsync('portal:stores')
        settle({ kind: 'approved', payment })
        return true
      }
      if (FAILED_STATUSES.includes(payment.status)) {
        settle({ kind: 'failed', payment, status: payment.status as FailedStatus })
        return true
      }
      return false
    }
    /** 403 (no es OWNER) y 404 (referencia de otro almacén) terminan el ciclo. */
    const fatal = (error: unknown): boolean => {
      if (error instanceof ApiError && (error.status === 403 || error.status === 404 || error.status === 401) && !isCode(error, 'PAYMENT_TRANSACTION_NOT_FOUND')) {
        settle({ kind: 'error', error })
        return true
      }
      return false
    }

    async function poll() {
      try {
        const payment = await (await getSubscriptionService()).payment(checkout.storeId, checkout.reference)
        if (!active) return
        failures = 0
        if (apply(payment)) return
      } catch (error) {
        if (!active || fatal(error)) return
        failures += 1
        if (failures >= MAX_FAILURES) {
          settle({ kind: 'error', error })
          return
        }
      }
      const delay = pollDelay(attempt++)
      if (Date.now() + delay > deadline) {
        settle({ kind: 'timeout' })
        return
      }
      timer = window.setTimeout(() => void poll(), delay)
    }

    async function start() {
      if (transactionId && !rateLimited.current) {
        try {
          const payment = await (await getSubscriptionService()).syncPayment(checkout.storeId, checkout.reference, transactionId)
          if (!active) return
          if (apply(payment)) return
        } catch (error) {
          if (!active) return
          // 429: se sigue solo con el GET. 404 de transacción, 409 de referencia, 400 o red: el GET dice el estado real.
          if (isCode(error, 'PAYMENT_SYNC_RATE_LIMITED')) rateLimited.current = true
          else if (fatal(error)) return
        }
      }
      void poll()
    }

    void start()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [checkout, transactionId, round])

  return result && result.round === round ? result.phase : { kind: 'checking' }
}
