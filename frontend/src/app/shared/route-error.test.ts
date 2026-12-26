// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { RouteError } from './route-error'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('RouteError', () => {
  it('retira la carcasa del build al montar', async () => {
    document.body.innerHTML = '<div id="app-shell" data-shell="inicio"></div><div id="root"></div>'
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter([
      {
        path: '/',
        loader: () => {
          throw new Error('chunk roto')
        },
        element: null,
        errorElement: createElement(RouteError),
      },
    ])
    const root = createRoot(document.getElementById('root')!)
    await act(async () => root.render(createElement(RouterProvider, { router })))
    expect(document.getElementById('app-shell')).toBeNull()
    expect(document.body.textContent).toContain('Esta página no cargó bien')
    await act(async () => root.unmount())
  })
})
