import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cachedGet, clearHttpCache, type HttpResult } from './http'

const json = (body: unknown, headers: Record<string, string> = {}, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

describe('cachedGet', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    clearHttpCache()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('sirve desde memoria una respuesta pública con ETag reciente', async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [1] }, { ETag: '"v1"' }))

    const first = (await cachedGet<{ items: number[] }>('/api/v1/marketplace/categories')) as HttpResult<{ items: number[] }>
    const second = (await cachedGet<{ items: number[] }>('/api/v1/marketplace/categories')) as HttpResult<{ items: number[] }>

    expect(first.data).toEqual({ items: [1] })
    expect(second.data).toEqual({ items: [1] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('revalida con If-None-Match al volver el foco y usa el cuerpo guardado ante un 304', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ v: 1 }, { ETag: '"v1"' }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))

    await cachedGet('/api/v1/marketplace/brands')
    window.dispatchEvent(new Event('focus'))
    const again = (await cachedGet<{ v: number }>('/api/v1/marketplace/brands')) as HttpResult<{ v: number }>

    expect(again.status).toBe(304)
    expect(again.data).toEqual({ v: 1 })
    const headers = fetchMock.mock.calls[1]![1]?.headers as Record<string, string>
    expect(headers['If-None-Match']).toBe('"v1"')
  })

  it('nunca cachea peticiones con Authorization ni el inicio con anuncios', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ ok: true }, { ETag: '"x"' })))

    await cachedGet('/api/v1/me/profile', { headers: { Authorization: 'Bearer t' } })
    await cachedGet('/api/v1/me/profile', { headers: { Authorization: 'Bearer t' } })
    await cachedGet('/api/v1/marketplace/home')
    await cachedGet('/api/v1/marketplace/home')

    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('no guarda búsquedas con patrocinados (tokens de un solo uso)', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ sponsored: [{ token: 'once' }] }, { ETag: '"s"' })))

    await cachedGet('/api/v1/marketplace/search?q=filtro')
    await cachedGet('/api/v1/marketplace/search?q=filtro')

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('devuelve la respuesta de error sin cachearla', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { code: 'X' } }, {}, 503))

    const result = await cachedGet('/api/v1/marketplace/categories')

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(503)
  })
})
