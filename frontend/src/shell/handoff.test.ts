// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { armShellSafety, currentShell, retireShell, SHELL_SAFETY_MS, useShellHandoff } from './handoff'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

function mountShell(name = 'inicio') {
  document.body.innerHTML = `<div id="app-shell" data-shell="${name}"><main id="contenido"><input id="q"></main></div><div id="root"></div>`
}

function Probe({ ready }: { ready: boolean }) {
  useShellHandoff(ready)
  return null
}

async function render(ready: boolean) {
  const root = createRoot(document.getElementById('root')!)
  await act(async () => root.render(createElement(Probe, { ready })))
  return root
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('retireShell', () => {
  it('retira la carcasa y es idempotente', () => {
    mountShell()
    expect(currentShell()).toBe('inicio')
    retireShell()
    expect(document.getElementById('app-shell')).toBeNull()
    expect(() => retireShell()).not.toThrow()
    expect(currentShell()).toBeUndefined()
  })

  it('no hace nada si no hay carcasa', () => {
    document.body.innerHTML = '<div id="root"><main id="contenido"></main></div>'
    expect(() => retireShell()).not.toThrow()
    expect(document.getElementById('contenido')).not.toBeNull()
  })

  it('pasa el foco al contenido de la app si estaba en la carcasa', () => {
    mountShell()
    document.getElementById('root')!.innerHTML = '<main id="contenido" tabindex="-1" data-app></main>'
    document.getElementById('q')!.focus()
    retireShell()
    expect(document.getElementById('app-shell')).toBeNull()
    expect(document.activeElement).toBe(document.querySelector('main[data-app]'))
  })
})

describe('armShellSafety', () => {
  afterEach(() => vi.useRealTimers())

  it('retira la carcasa a los 10 s', () => {
    vi.useFakeTimers()
    mountShell()
    armShellSafety()
    vi.advanceTimersByTime(SHELL_SAFETY_MS - 1)
    expect(document.getElementById('app-shell')).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(document.getElementById('app-shell')).toBeNull()
  })

  it('no programa nada sin carcasa', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div id="root"></div>'
    armShellSafety()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('useShellHandoff', () => {
  it('no retira la carcasa mientras ready es false', async () => {
    mountShell()
    await render(false)
    expect(document.getElementById('app-shell')).not.toBeNull()
  })

  it('la retira una sola vez cuando ready es true', async () => {
    mountShell()
    const root = await render(true)
    expect(document.getElementById('app-shell')).toBeNull()
    // Una carcasa nueva no se vuelve a retirar si `ready` no cambia: el efecto corre una sola vez.
    const again = document.createElement('div')
    again.id = 'app-shell'
    document.body.prepend(again)
    await act(async () => root.render(createElement(Probe, { ready: true })))
    expect(document.getElementById('app-shell')).not.toBeNull()
  })

  it('no hace nada si no existe la carcasa', async () => {
    document.body.innerHTML = '<div id="root"></div>'
    await render(true)
    expect(document.getElementById('root')).not.toBeNull()
  })
})
