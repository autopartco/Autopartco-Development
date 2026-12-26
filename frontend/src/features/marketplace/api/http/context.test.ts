import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const authMocks = vi.hoisted(() => ({
  getAuthService: vi.fn(),
  getAccessToken: vi.fn(),
}))

vi.mock('@/features/auth/api/auth-service', () => ({ getAuthService: authMocks.getAuthService }))
vi.mock('@/features/auth/api/http/http-auth-service', () => ({ getAccessToken: authMocks.getAccessToken }))

import { createHttpContext } from './context'

function stubStorage(hint: boolean) {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (hint && key === 'ap:session-hint' ? '1' : null),
    setItem: () => undefined,
    removeItem: () => undefined,
  })
}

function stubFetch() {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sentHeaders(fetchMock: ReturnType<typeof stubFetch>): Record<string, string> {
  const calls = fetchMock.mock.calls as unknown as [string, { headers: Record<string, string> | Headers }][]
  const headers = calls[0][1].headers
  return headers instanceof Headers ? Object.fromEntries(headers.entries()) : headers
}

beforeEach(() => {
  authMocks.getAuthService.mockReset()
  authMocks.getAccessToken.mockReset()
})
afterEach(() => vi.unstubAllGlobals())

describe('bearer con pista de sesión', () => {
  it('sin pista no espera al servicio de cuentas: hace el fetch sin Authorization y deja la recuperación en marcha', async () => {
    stubStorage(false)
    authMocks.getAuthService.mockReturnValue(new Promise(() => {}))
    const fetchMock = stubFetch()

    await createHttpContext('/api/v1').get('/marketplace/products/x')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const headers = sentHeaders(fetchMock)
    expect(Object.keys(headers).map((name) => name.toLowerCase())).not.toContain('authorization')
    expect(authMocks.getAuthService).toHaveBeenCalledTimes(1)
  })

  it('con pista envía Authorization con el token de la sesión', async () => {
    stubStorage(true)
    authMocks.getAuthService.mockResolvedValue({})
    authMocks.getAccessToken.mockResolvedValue('tok-123')
    const fetchMock = stubFetch()

    await createHttpContext('/api/v1').get('/marketplace/products/x')

    expect(sentHeaders(fetchMock).Authorization).toBe('Bearer tok-123')
  })
})
