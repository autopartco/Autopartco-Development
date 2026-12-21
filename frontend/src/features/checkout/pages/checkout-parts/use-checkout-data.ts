import { useCallback, useEffect, useState } from 'react'
import { getAddressService, getCheckoutService } from '../../api/checkout-service'
import type { CheckoutOptionsDto, PersonAddressDto } from '../../api/types'

/** Direcciones del comprador: carga, error con reintento y alta local de una nueva. */
export function useAddresses() {
  const [state, setState] = useState<{ status: 'loading' | 'error' | 'ready'; data: PersonAddressDto[] }>({ status: 'loading', data: [] })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getAddressService()
      .then((service) => service.list())
      .then(
        (data) => active && setState({ status: 'ready', data }),
        () => active && setState({ status: 'error', data: [] }),
      )
    return () => {
      active = false
    }
  }, [attempt])

  const reload = useCallback(() => {
    setState((current) => ({ ...current, status: 'loading' }))
    setAttempt((value) => value + 1)
  }, [])
  const add = useCallback((address: PersonAddressDto) => {
    setState((current) => ({
      status: 'ready',
      data: [...(address.isDefault ? current.data.map((item) => ({ ...item, isDefault: false })) : current.data), address],
    }))
  }, [])
  return { ...state, reload, add }
}

/** Proveedor y métodos activos (`GET /marketplace/checkout-options`); el servidor es la fuente de verdad. */
export function useCheckoutOptions() {
  const [state, setState] = useState<{ status: 'loading' | 'error' | 'ready'; data?: CheckoutOptionsDto }>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getCheckoutService()
      .then((service) => service.options())
      .then(
        (data) => active && setState({ status: 'ready', data }),
        () => active && setState({ status: 'error' }),
      )
    return () => {
      active = false
    }
  }, [attempt])

  const reload = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }, [])
  return { ...state, reload }
}
