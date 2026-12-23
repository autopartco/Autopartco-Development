import { describe, expect, it } from 'vitest'
import { landingPageOf } from './landing-pages'

describe('landingPageOf', () => {
  it('reconoce las páginas públicas de entrada', () => {
    expect(landingPageOf('/')).toBe('home')
    expect(landingPageOf('/buscar')).toBe('search')
    expect(landingPageOf('/categorias')).toBe('categories')
    expect(landingPageOf('/categoria/motor')).toBe('category')
    expect(landingPageOf('/producto/065ee359')).toBe('product')
    expect(landingPageOf('/tiendas')).toBe('stores')
    expect(landingPageOf('/Tiendas/58c4319e/')).toBe('store')
    expect(landingPageOf('/servicios')).toBe('services')
    expect(landingPageOf('/servicio/1')).toBe('service')
    expect(landingPageOf('/carrito')).toBe('cart')
  })

  it('ignora las demás rutas', () => {
    expect(landingPageOf('/portal/1/inicio')).toBeNull()
    expect(landingPageOf('/admin')).toBeNull()
    expect(landingPageOf('/checkout')).toBeNull()
    expect(landingPageOf('/categoria/motor/extra')).toBeNull()
    expect(landingPageOf('/buscarx')).toBeNull()
  })
})
