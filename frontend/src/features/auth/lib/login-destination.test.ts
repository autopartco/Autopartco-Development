import { describe, expect, it } from 'vitest'
import { loginDestination, type LoginFacts } from './login-destination'

const SETUP = '/seller/setup'
const facts = (roles: string[], extra: Partial<LoginFacts> = {}): LoginFacts => ({
  roles,
  hasActiveStore: false,
  setupPending: false,
  ...extra,
})

describe('loginDestination', () => {
  it('lleva cada cuenta a su panel cuando entra sin destino', () => {
    expect(loginDestination(facts(['ROLE_STORE_MANAGER']), '/', SETUP)).toBe('/portal')
    expect(loginDestination(facts(['ROLE_ROOT']), '/', SETUP)).toBe('/admin')
    expect(loginDestination(facts(['ROLE_STAFF', 'PLATFORM_APPLICATIONS']), '/', SETUP)).toBe('/admin')
    expect(loginDestination(facts(['ROLE_CUSTOMER']), '/', SETUP)).toBe('/')
  })

  it('un cliente colaborador o con almacén propio va al portal', () => {
    expect(loginDestination(facts(['ROLE_CUSTOMER'], { hasActiveStore: true }), '/', SETUP)).toBe('/portal')
  })

  it('un cliente con alta aprobada sin configurar va a terminarla', () => {
    expect(loginDestination(facts(['ROLE_CUSTOMER'], { setupPending: true }), '/', SETUP)).toBe(SETUP)
    expect(loginDestination(facts(['ROLE_CUSTOMER'], { setupPending: true }), '/portal/x', SETUP)).toBe(SETUP)
  })

  it('respeta la página de la que venía', () => {
    expect(loginDestination(facts(['ROLE_STORE_MANAGER']), '/checkout', SETUP)).toBe('/checkout')
    expect(loginDestination(facts(['ROLE_ROOT']), '/producto/1', SETUP)).toBe('/producto/1')
    expect(loginDestination(facts(['ROLE_CUSTOMER'], { setupPending: true }), '/carrito', SETUP)).toBe('/carrito')
  })

  it('una cuenta sin roles conocidos se queda donde iba', () => {
    expect(loginDestination(facts([]), '/', SETUP)).toBe('/')
  })
})
