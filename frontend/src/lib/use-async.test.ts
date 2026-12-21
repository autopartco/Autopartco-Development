import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ASYNC_MAX_ENTRIES, ASYNC_TTL_MS, invalidateAsync, preloadAsync, useAsync } from './use-async'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('preloadAsync', () => {
  it('no repite la carga de una clave en curso ni de una ya resuelta', async () => {
    const fetcher = vi.fn(() => Promise.resolve({ id: 1 }))

    preloadAsync('stores:test-1', fetcher)
    preloadAsync('stores:test-1', fetcher)
    await flush()
    preloadAsync('stores:test-1', fetcher)

    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('tras invalidar la clave vuelve a pedirla', async () => {
    const fetcher = vi.fn(() => Promise.resolve({ id: 2 }))

    preloadAsync('stores:test-2', fetcher)
    await flush()
    invalidateAsync('stores:test-2')
    preloadAsync('stores:test-2', fetcher)

    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('no guarda los datos con anuncios de un solo uso', async () => {
    const fetcher = vi.fn(() => Promise.resolve({ sponsored: [{ token: 'once' }] }))

    preloadAsync('search:test-3', fetcher)
    await flush()
    preloadAsync('search:test-3', fetcher)

    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('ignora el error de una precarga y permite reintentar', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('caído')).mockResolvedValueOnce({ id: 4 })

    preloadAsync('stores:test-4', fetcher)
    await flush()
    preloadAsync('stores:test-4', fetcher)

    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})

describe('caducidad y límite', () => {
  afterEach(() => vi.useRealTimers())

  it('sirve lo guardado mientras está fresco y vuelve al servidor al caducar', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn(() => Promise.resolve({ id: 5 }))

    preloadAsync('stores:ttl', fetcher)
    await vi.runAllTimersAsync()
    vi.advanceTimersByTime(ASYNC_TTL_MS - 1)
    preloadAsync('stores:ttl', fetcher)
    expect(fetcher).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1)
    preloadAsync('stores:ttl', fetcher)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('descarta las claves usadas hace más tiempo al pasar el límite', async () => {
    invalidateAsync('lru:')
    const fetcher = vi.fn(() => Promise.resolve({ ok: true }))
    for (let i = 0; i <= ASYNC_MAX_ENTRIES; i += 1) preloadAsync(`lru:${i}`, fetcher)
    await flush()
    fetcher.mockClear()

    preloadAsync(`lru:${ASYNC_MAX_ENTRIES}`, fetcher)
    expect(fetcher).not.toHaveBeenCalled()
    preloadAsync('lru:0', fetcher)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('cancelación', () => {
  it('invalidar una clave cancela su petición en curso', () => {
    let signal: AbortSignal | undefined
    preloadAsync('stores:abort-1', (s) => {
      signal = s
      return new Promise(() => undefined)
    })

    invalidateAsync('stores:abort-1')

    expect(signal?.aborted).toBe(true)
  })

  it('desmontar la última pantalla que espera la carga la cancela; si otra la espera, no', async () => {
    const signals: AbortSignal[] = []
    const fetcher = (s: AbortSignal) => {
      signals.push(s)
      return new Promise<never>(() => undefined)
    }
    function Screen() {
      useAsync('stores:abort-2', fetcher)
      return null
    }
    const first = createRoot(document.createElement('div'))
    const second = createRoot(document.createElement('div'))
    await act(async () => {
      first.render(createElement(Screen))
      second.render(createElement(Screen))
    })
    expect(signals).toHaveLength(1)

    await act(async () => first.unmount())
    await act(() => flush())
    expect(signals[0].aborted).toBe(false)

    await act(async () => second.unmount())
    await act(() => flush())
    expect(signals[0].aborted).toBe(true)
  })
})
