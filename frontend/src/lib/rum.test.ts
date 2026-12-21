import { describe, expect, it } from 'vitest'
import { cumulativeLayoutShift, deviceOf, routeTemplate } from './rum'

describe('rum', () => {
  it('arma la plantilla de ruta sin la URL real', () => {
    expect(routeTemplate([{ route: {} }, { route: { path: '/' } }, { route: { path: 'producto/:id' } }])).toBe('/producto/:id')
    expect(routeTemplate([{ route: { path: '/portal/:storeId' } }, { route: { path: 'equipo/' } }])).toBe('/portal/:storeId/equipo')
    expect(routeTemplate([{ route: { path: '/' } }])).toBe('/')
    expect(routeTemplate([{ route: { path: '/categorias/*' } }])).toBe('/categorias/:resto')
    // Lo que el servidor rechazaría no se envía.
    expect(routeTemplate([{ route: { path: '/categoría/:id' } }])).toBe('')
    expect(routeTemplate([{ route: { path: '/v2/:id' } }])).toBe('')
  })

  it('clasifica el dispositivo por ancho', () => {
    expect([deviceOf(375), deviceOf(800), deviceOf(1280)]).toEqual(['mobile', 'tablet', 'desktop'])
  })

  it('calcula CLS por ventanas de sesión', () => {
    const shifts = [
      { startTime: 100, value: 0.05, hadRecentInput: false },
      { startTime: 500, value: 0.05, hadRecentInput: false },
      { startTime: 700, value: 0.5, hadRecentInput: true },
      { startTime: 3000, value: 0.08, hadRecentInput: false },
    ]
    expect(cumulativeLayoutShift(shifts)).toBeCloseTo(0.1)
  })
})
