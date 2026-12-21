import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_BASE_URL, ApiError, apiRequest, detailNumber, forgetSharedGets } from './api'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('apiRequest', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    forgetSharedGets()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('acepta 202 sin cuerpo', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }))

    await expect(apiRequest('/marketplace/coverage/waitlist', { method: 'POST', body: {} })).resolves.toBeUndefined()
  })

  it('envía JSON con el token y devuelve el cuerpo', async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: true }))

    await expect(apiRequest('/me/profile', { method: 'PUT', body: { name: 'Ana' }, token: 't0k' })).resolves.toEqual({ ok: true })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`${API_BASE_URL}/me/profile`)
    expect(init?.method).toBe('PUT')
    expect(init?.body).toBe('{"name":"Ana"}')
    const headers = (init?.headers ?? {}) as Record<string, string>
    expect(headers.Authorization).toBe('Bearer t0k')
  })

  it('convierte el error del backend en ApiError con código y errores por campo', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'VALIDATION_ERROR', message: 'Revisa los campos.', details: { email: 'Correo inválido', limit: 3 } } }, 400),
    )

    const error = await apiRequest('/auth/register', { body: {} }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    const apiError = error as ApiError
    expect(apiError.status).toBe(400)
    expect(apiError.code).toBe('VALIDATION_ERROR')
    expect(apiError.fieldErrors).toEqual({ email: 'Correo inválido' })
    expect(detailNumber(apiError, 'limit')).toBe(3)
  })

  it('sin red lanza un ApiError con mensaje para el usuario', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(apiRequest('/marketplace/categories')).rejects.toThrow(/No hay conexión/)
  })

  it('comparte dos GET idénticos en curso y una escritura invalida lo compartido', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ n: 1 })))

    await Promise.all([apiRequest('/me/stores', { token: 'a' }), apiRequest('/me/stores', { token: 'a' })])
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await apiRequest('/me/stores', { method: 'POST', body: {}, token: 'a' })
    await apiRequest('/me/stores', { token: 'a' })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('204 devuelve undefined', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

    await expect(apiRequest('/me/sessions/1', { method: 'DELETE', token: 't' })).resolves.toBeUndefined()
  })
})
