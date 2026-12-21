import type { AddressService, CheckoutService } from './types'

let checkoutPromise: Promise<CheckoutService> | undefined
let addressPromise: Promise<AddressService> | undefined

/** Implementación HTTP; cada implementación se descarga bajo demanda. */
export function getCheckoutService(): Promise<CheckoutService> {
  checkoutPromise ??=
    import('./http/http-checkout-service').then((module) => module.createHttpCheckoutService())
  return checkoutPromise
}

export function getAddressService(): Promise<AddressService> {
  addressPromise ??=
    import('./http/http-address-service').then((module) => module.createHttpAddressService())
  return addressPromise
}
