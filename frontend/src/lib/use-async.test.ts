import { describe, expect, it, vi } from 'vitest'
import { invalidateAsync, preloadAsync } from './use-async'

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
