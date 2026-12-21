import { describe, expect, it, vi } from 'vitest'
import type { RouteObject } from 'react-router'
import { APP_ROOT_ID, appOf, createAppPatcher } from './apps'

const routes = (name: string): RouteObject[] => [{ path: name }]

function loaders() {
  return {
    admin: vi.fn(() => Promise.resolve({ routes: routes('admin') })),
    portal: vi.fn(() => Promise.resolve({ routes: routes('portal') })),
    marketplace: vi.fn(() => Promise.resolve({ routes: routes('marketplace') })),
  }
}

const signal = (aborted = false) => {
  const controller = new AbortController()
  if (aborted) controller.abort()
  return controller.signal
}

describe('appOf', () => {
  it('clasifica por prefijo completo y sin distinguir mayúsculas', () => {
    expect(appOf('/admin')).toBe('admin')
    expect(appOf('/admin/resumen')).toBe('admin')
    expect(appOf('/Portal/123/inicio')).toBe('portal')
    expect(appOf('/portalx')).toBe('marketplace')
    expect(appOf('/administracion')).toBe('marketplace')
    expect(appOf('/producto/1')).toBe('marketplace')
  })
})

describe('createAppPatcher', () => {
  it('añade las rutas de cada app una sola vez bajo la raíz', async () => {
    const apps = loaders()
    const patchApp = createAppPatcher(apps)
    const patch = vi.fn()

    await patchApp({ path: '/portal/1/inicio', signal: signal(), patch })
    await patchApp({ path: '/portal/1/pedidos', signal: signal(), patch })

    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch).toHaveBeenCalledWith(APP_ROOT_ID, routes('portal'))
  })

  it('si la navegación se abortó mientras bajaba el chunk, la siguiente vuelve a añadir la app', async () => {
    const apps = loaders()
    const patchApp = createAppPatcher(apps)
    const patch = vi.fn()

    await patchApp({ path: '/admin/resumen', signal: signal(true), patch })
    expect(patch).not.toHaveBeenCalled()

    await patchApp({ path: '/admin/pedidos', signal: signal(), patch })
    expect(patch).toHaveBeenCalledWith(APP_ROOT_ID, routes('admin'))
  })

  it('si falla la descarga, no marca la app y la deja reintentar', async () => {
    const apps = loaders()
    apps.marketplace.mockRejectedValueOnce(new Error('chunk'))
    const patchApp = createAppPatcher(apps)
    const patch = vi.fn()

    await expect(patchApp({ path: '/', signal: signal(), patch })).rejects.toThrow('chunk')
    await patchApp({ path: '/', signal: signal(), patch })

    expect(patch).toHaveBeenCalledTimes(1)
  })
})
