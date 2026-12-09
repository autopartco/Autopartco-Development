import { describe, expect, it } from 'vitest'
import { loginPathFor, safeReturnPath } from './return-path'

describe('safeReturnPath', () => {
  it('acepta rutas internas y conserva consulta y ancla', () => {
    expect(safeReturnPath('/portal/productos?pagina=2#lista')).toBe('/portal/productos?pagina=2#lista')
  })

  it.each([
    'https://evil.example/',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    'portal',
    '/a\u0000b',
    '',
    undefined,
    42,
  ])('descarta destinos externos o raros: %s', (value) => {
    expect(safeReturnPath(value, '/inicio')).toBe('/inicio')
  })

  it('descarta destinos demasiado largos', () => {
    expect(safeReturnPath(`/${'a'.repeat(2001)}`)).toBe('/')
  })
})

describe('loginPathFor', () => {
  it('codifica el destino interno en ?next=', () => {
    expect(loginPathFor('/carrito?x=1')).toBe('/ingresar?next=%2Fcarrito%3Fx%3D1')
  })

  it('omite next si el destino no es seguro', () => {
    expect(loginPathFor('https://evil.example')).toBe('/ingresar')
  })
})
