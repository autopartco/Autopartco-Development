import { renderToStaticMarkup } from 'react-dom/server'
import { HOME_DOCUMENT_TITLE } from '@/features/marketplace/home/home-hero-layout'
import { CATEGORIES_DOCUMENT_TITLE } from '@/features/marketplace/pages/categories-parts/categories-intro'
import { STORES_DOCUMENT_TITLE } from '@/features/marketplace/pages/stores-parts/stores-intro'
import { servicesDocumentTitle } from '@/features/services/lib/titles'
import { CategoriesView, HomeView, ServicesView, ShellDocument, StoresView } from './views'

/**
 * Entrada del build SSR (`vite build --ssr src/shell/render.tsx --outDir dist-ssr`). La usa `scripts/build-shells.mjs`
 * para escribir `dist/_shell/<nombre>.html` (ADR 0014 §2.1). Marcado estático: no se hidrata (§2.3).
 */
export const SHELLS = {
  inicio: { path: '/', title: HOME_DOCUMENT_TITLE, View: HomeView },
  categorias: { path: '/categorias', title: CATEGORIES_DOCUMENT_TITLE, View: CategoriesView },
  servicios: { path: '/servicios', title: servicesDocumentTitle(), View: ServicesView },
  tiendas: { path: '/tiendas', title: STORES_DOCUMENT_TITLE, View: StoresView },
} as const

export type ShellName = keyof typeof SHELLS

export const SHELL_NAMES = Object.keys(SHELLS) as ShellName[]

export interface RenderedShell {
  name: ShellName
  path: string
  title: string
  html: string
}

export function renderShell(name: ShellName): RenderedShell {
  const { path, title, View } = SHELLS[name]
  const html = renderToStaticMarkup(
    <ShellDocument path={path}>
      <View />
    </ShellDocument>,
  )
  return { name, path, title, html }
}

export function renderShells(): RenderedShell[] {
  return SHELL_NAMES.map(renderShell)
}
