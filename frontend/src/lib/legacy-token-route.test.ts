import { describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { withLegacyGet } from './legacy-token-route'

describe('withLegacyGet', () => {
  it('usa el GET antiguo si el backend aún no tiene la ruta POST', async () => {
    const legacy = vi.fn(() => Promise.resolve('ok'))
    await expect(withLegacyGet(() => Promise.reject(new ApiError('x', { status: 401 })), legacy)).resolves.toBe('ok')
    expect(legacy).toHaveBeenCalledTimes(1)
  })

  it('no repite cuando el token es inválido o vencido', async () => {
    const legacy = vi.fn(() => Promise.resolve('ok'))
    await expect(withLegacyGet(() => Promise.reject(new ApiError('vencido', { status: 400 })), legacy)).rejects.toThrow('vencido')
    expect(legacy).not.toHaveBeenCalled()
  })
})
