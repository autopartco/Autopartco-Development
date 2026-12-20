import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Branch } from './api/types'
import { PortalContext, type PortalContextValue } from './context'
import { useReportBranchParam } from './hooks'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const branch = (id: string) => ({ id, name: id, state: 'ACTIVE' }) as Branch

function Probe() {
  return createElement('output', null, useReportBranchParam())
}

async function reportBranch(url: string, portal: Partial<PortalContextValue>) {
  const value = { branchId: undefined, activeBranches: [], storeWide: true, ...portal } as PortalContextValue
  const element = createElement(PortalContext.Provider, { value }, createElement(Probe))
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [url] })
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(createElement(RouterProvider, { router })))
  const text = container.textContent ?? ''
  act(() => root.unmount())
  return text
}

describe('useReportBranchParam (S7)', () => {
  it('el propietario puede ver todas las sucursales juntas', async () => {
    expect(await reportBranch('/r', { storeWide: true, activeBranches: [branch('a'), branch('b')] })).toBe('')
  })

  it('el personal limitado ve una sucursal a la vez: la elegida o la primera', async () => {
    expect(await reportBranch('/r', { storeWide: false, activeBranches: [branch('a'), branch('b')] })).toBe('a')
    expect(await reportBranch('/r?sucursal=b', { storeWide: false, activeBranches: [branch('a'), branch('b')] })).toBe('b')
    expect(await reportBranch('/r?sucursal=todas', { storeWide: false, activeBranches: [branch('a')] })).toBe('a')
  })
})
