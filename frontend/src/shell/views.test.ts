import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

/*
 * La carcasa solo sirve si su elemento LCP mide igual que el de la app (ADR 0014): aquí se renderiza cada página real
 * (con los datos aún cargando, como en la primera pintura) y su carcasa, y se comparan el `<h1>` y, en `/tiendas` y
 * `/servicios`, el bloque de introducción: mismo texto y mismas clases en él y en cada contenedor hasta `<main>`.
 */

const loading = { status: 'loading' as const, data: undefined, error: undefined, isStale: false, retry: () => {} }

vi.mock('@/features/marketplace/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/marketplace/hooks')>()),
  useCapabilities: () => undefined,
  useHome: () => loading,
  useStoreSearch: () => loading,
  useListingSearch: () => loading,
  useSearchSuggestions: () => ({ data: undefined, loading: false }),
  useVehicleMakes: () => loading,
  useVehicleModels: () => loading,
  useVehicleVersions: () => loading,
}))

vi.mock('@/features/services/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/services/hooks')>()),
  useServiceCategories: () => loading,
  useServiceSearch: () => loading,
}))

vi.mock('@/features/location/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/location/hooks')>()),
  useCoverage: () => ({ status: 'loading', isLoading: true }),
}))

// Fuera del bloque comparado: la cobertura del inicio y los resultados de servicios dependen de ubicación y datos.
vi.mock('@/features/location/components/coverage-notice', () => ({ CoverageNotice: () => null }))
vi.mock('@/features/location/components/location-picker', () => ({ LocationPicker: () => null }))
vi.mock('@/features/services/components/service-results', () => ({ ServiceResults: () => null }))

const { renderShell, SHELL_NAMES } = await import('./render')
const { HomeHero } = await import('@/features/marketplace/home/home-hero')
const { HOME_DOCUMENT_TITLE } = await import('@/features/marketplace/home/home-hero-layout')
const { default: CategoriesPage } = await import('@/features/marketplace/pages/categories-page')
const { default: ServicesPage } = await import('@/features/services/pages/services-page')
const { default: StoresPage } = await import('@/features/marketplace/pages/stores-page')

function mount(html: string): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = html
  return root
}

function renderPage(path: string, Page: ComponentType): HTMLElement {
  return mount(renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Page))))
}

/** Etiqueta y clases del elemento y de cada antecesor hasta `stop` (sin incluirlo). */
function chain(element: Element, stop: Element): string[] {
  const out: string[] = []
  for (let node: Element | null = element; node && node !== stop; node = node.parentElement) {
    out.push(`${node.tagName.toLowerCase()}.${node.getAttribute('class') ?? ''}`)
  }
  return out
}

/** Elemento más interno cuyo texto empieza por `prefix`. */
function byText(root: Element, prefix: string): Element {
  const matches = [...root.querySelectorAll('*')].filter((node) => node.textContent?.trim().startsWith(prefix))
  const deepest = matches.filter((node) => !matches.some((other) => other !== node && node.contains(other)))
  expect(deepest).toHaveLength(1)
  return deepest[0]
}

const CASES = {
  inicio: { path: '/', Page: HomeHero, title: HOME_DOCUMENT_TITLE, intro: undefined },
  categorias: { path: '/categorias', Page: CategoriesPage, title: undefined, intro: undefined },
  servicios: { path: '/servicios', Page: ServicesPage, title: undefined, intro: 'Alineación, cambio de aceite' },
  tiendas: { path: '/tiendas', Page: StoresPage, title: undefined, intro: 'Almacenes y talleres cerca de' },
} as const

describe('carcasas del build', () => {
  it('hay una vista por cada ruta con carcasa', () => {
    expect(SHELL_NAMES.toSorted()).toEqual(Object.keys(CASES).toSorted())
  })

  describe.each(SHELL_NAMES)('%s', (name) => {
    const spec = CASES[name]
    const shell = renderShell(name)
    const shellRoot = mount(shell.html)
    const shellMain = shellRoot.querySelector('main#contenido')
    const pageRoot = renderPage(spec.path, spec.Page)

    it('es marcado estático, sin scripts, con cabecera y <main>', () => {
      expect(shell.path).toBe(spec.path)
      expect(shell.html).not.toMatch(/<script/i)
      expect(shellRoot.querySelector('header')).not.toBeNull()
      expect(shellMain).not.toBeNull()
      expect(shellRoot.querySelector('form[action="/buscar"]')).not.toBeNull()
    })

    it('renderiza un único <h1>, con el texto, las clases y los contenedores de la página', () => {
      const shellH1 = shellRoot.querySelectorAll('h1')
      const pageH1 = pageRoot.querySelectorAll('h1')
      expect(shellH1).toHaveLength(1)
      expect(pageH1).toHaveLength(1)
      expect(shellH1[0].className).toBe(pageH1[0].className)
      expect(shellH1[0].textContent).toBe(pageH1[0].textContent)
      expect(chain(shellH1[0], shellMain!)).toEqual(chain(pageH1[0], pageRoot))
    })

    it('usa el título del documento de la página', () => {
      const pageTitle = spec.title ?? pageRoot.querySelector('title')?.textContent
      expect(shell.title).toBe(pageTitle)
    })

    if (spec.intro) {
      const prefix = spec.intro
      it('reproduce el bloque de introducción (elemento LCP) con las mismas clases', () => {
        const shellIntro = byText(shellMain!, prefix)
        const pageIntro = byText(pageRoot, prefix)
        expect(shellIntro.textContent).toBe(pageIntro.textContent)
        expect(shellIntro.className).toBe(pageIntro.className)
        expect(chain(shellIntro, shellMain!)).toEqual(chain(pageIntro, pageRoot))
      })
    }
  })
})
