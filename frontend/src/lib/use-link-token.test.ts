import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { readLinkToken, useLinkToken } from './use-link-token'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Probe() {
  return createElement('output', null, useLinkToken())
}

async function open(url: string) {
  const router = createMemoryRouter([{ path: '*', element: createElement(Probe) }], { initialEntries: [url] })
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(createElement(RouterProvider, { router })))
  const { pathname, search, hash } = router.state.location
  const token = container.textContent ?? ''
  act(() => root.unmount())
  return { token, url: `${pathname}${search}${hash}` }
}

describe('useLinkToken', () => {
  it('lee el token del fragmento y lo quita de la URL', async () => {
    expect(await open('/verify-email#token=abc_DEF-1')).toEqual({ token: 'abc_DEF-1', url: '/verify-email' })
  })

  it('acepta los enlaces viejos con ?token= y conserva el resto de la consulta', async () => {
    expect(await open('/seller/invitation?ref=mail&token=xyz')).toEqual({ token: 'xyz', url: '/seller/invitation?ref=mail' })
  })

  it('prefiere el fragmento y devuelve vacío sin token', () => {
    expect(readLinkToken('?token=old', '#token=new')).toBe('new')
    expect(readLinkToken('', '')).toBe('')
  })
})
