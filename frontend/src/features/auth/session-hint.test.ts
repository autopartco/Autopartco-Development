import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearSessionHint, hasSessionHint, setSessionHint } from './session-hint'

function fakeStorage(overrides: Partial<Storage> = {}): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: () => null,
    length: 0,
    ...overrides,
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('session-hint', () => {
  it('sin pista guardada devuelve false; set y clear la alternan', () => {
    vi.stubGlobal('localStorage', fakeStorage())
    expect(hasSessionHint()).toBe(false)
    setSessionHint()
    expect(hasSessionHint()).toBe(true)
    clearSessionHint()
    expect(hasSessionHint()).toBe(false)
  })

  it('si localStorage lanza, hasSessionHint devuelve true y set/clear no lanzan', () => {
    const boom = () => {
      throw new Error('bloqueado')
    }
    vi.stubGlobal('localStorage', fakeStorage({ getItem: boom, setItem: boom, removeItem: boom }))
    expect(hasSessionHint()).toBe(true)
    expect(() => setSessionHint()).not.toThrow()
    expect(() => clearSessionHint()).not.toThrow()
  })

  it('sin localStorage devuelve true', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(hasSessionHint()).toBe(true)
  })
})
