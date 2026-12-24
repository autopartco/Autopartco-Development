import type { ReactNode } from 'react'
import { Link, MemoryRouter, NavLink } from 'react-router'
import { ShoppingCartIcon } from 'lucide-react'
import {
  APP_FRAME_CLASS,
  HEADER_ACTIONS_CLASS,
  HEADER_CLASS,
  HEADER_GRID_CLASS,
  HEADER_LOGO_CLASS,
  HEADER_NAV_CLASS,
  headerSearchBoxClass,
  headerSearchCellClass,
  isSectionActive,
  MAIN_CLASS,
  NAV,
  navClass,
  SKIP_LINK_CLASS,
} from '@/apps/marketplace/layout/layout-frame'
import { Container, PAGE_PADDING_CLASS } from '@/components/common/page-header'
import { Logo } from '@/components/common/logo'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { StaticSearchBox } from '@/features/marketplace/components/search/search-box-frame'
import { HERO_ASIDE_CLASS, HERO_VEHICLE_GRID_CLASS, HomeHeroLayout, MapPlaceholder } from '@/features/marketplace/home/home-hero-layout'
import { CategoriesIntro, CategoriesSkeleton } from '@/features/marketplace/pages/categories-parts/categories-intro'
import { StoresIntro, StoresListSkeleton, StoresSearchForm } from '@/features/marketplace/pages/stores-parts/stores-intro'
import { ServiceCategories } from '@/features/services/components/service-categories'
import { SERVICES_CATEGORIES_SECTION_CLASS, ServicesIntro } from '@/features/services/components/services-intro'
import { cn } from '@/lib/utils'

/*
 * Carcasas del build (ADR 0014 §2.1): lo que está sobre el pliegue en `/`, `/categorias`, `/servicios` y `/tiendas`,
 * compuesto con los mismos componentes que la página (encabezado, hero, marco de cabecera y `<main>`), para que el
 * elemento LCP mida exactamente igual que el que pinta React. Solo marcado estático: sin sesión, ubicación, carrito,
 * `window`, `localStorage` ni servicios. Lo que depende de datos va como esqueleto con `ap-skeleton-delay` (§22.5).
 */

/** Bloque que aparece solo si la espera supera 300 ms (§22.5). */
function Delayed({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('ap-skeleton-delay', className)}>{children}</div>
}

/** Hueco de un control de la cabecera que aún no existe (ciudad, cuenta, menú): mismo tamaño, sin función. */
function HeaderSlot({ className }: { className?: string }) {
  return <span aria-hidden className={cn('ap-skeleton-delay block h-11 rounded-md bg-white/10 lg:h-10', className)} />
}

/**
 * Cabecera estática: misma rejilla y altos que `SiteHeader` (`layout-frame.ts`), logo real, buscador como
 * `<form action="/buscar">` y navegación desde xl. Ciudad, cuenta y menú son huecos del mismo tamaño hasta que llega la app.
 */
function ShellHeader({ pathname }: { pathname: string }) {
  // En el inicio el buscador del hero está a la vista al cargar: la cabecera oculta el suyo, como `SiteHeader`.
  const hideSearch = pathname === '/'
  return (
    <header className={HEADER_CLASS}>
      <Container className={HEADER_GRID_CLASS}>
        <div className={HEADER_LOGO_CLASS}>
          <Logo tone="dark" compact />
        </div>
        <div className={headerSearchCellClass(hideSearch)}>
          <div inert={hideSearch} className={headerSearchBoxClass(hideSearch)}>
            <StaticSearchBox tone="dark" shortcut className="min-w-0 flex-1" />
          </div>
          <HeaderSlot className="ml-auto w-24 md:hidden" />
        </div>
        <nav aria-label="Principal" className={HEADER_NAV_CLASS}>
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => navClass({ isActive: isSectionActive(item, pathname, isActive) })}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className={HEADER_ACTIONS_CLASS}>
          <HeaderSlot className="hidden w-32 md:block" />
          <Button
            variant="ghost"
            className="relative size-11 text-white hover:bg-sidebar-accent hover:text-white"
            nativeButton={false}
            render={<Link to="/carrito" aria-label="Carrito" />}
          >
            <ShoppingCartIcon className="size-5" aria-hidden />
          </Button>
          <HeaderSlot className="w-11 sm:w-24" />
          <HeaderSlot className="w-11 xl:hidden" />
        </div>
      </Container>
    </header>
  )
}

/** Marco de `RootLayout`: enlace de salto, cabecera y `<main>` con la misma reserva de alto. */
function ShellFrame({ pathname, children }: { pathname: string; children: ReactNode }) {
  return (
    <div className={APP_FRAME_CLASS}>
      <a href="#contenido" className={SKIP_LINK_CLASS}>
        Saltar al contenido
      </a>
      <ShellHeader pathname={pathname} />
      <main id="contenido" tabIndex={-1} className={MAIN_CLASS}>
        {children}
      </main>
    </div>
  )
}

export function HomeView() {
  return (
    <HomeHeroLayout
      search={<StaticSearchBox size="lg" />}
      vehicle={
        <Delayed className={cn('grid gap-3', HERO_VEHICLE_GRID_CLASS)}>
          <span className="sr-only" role="status">
            Cargando
          </span>
          {Array.from({ length: 3 }, (_, index) => (
            <span key={index} aria-hidden className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-11 w-full" />
            </span>
          ))}
        </Delayed>
      }
      aside={
        <Delayed className={HERO_ASIDE_CLASS}>
          <MapPlaceholder />
        </Delayed>
      }
    />
  )
}

export function CategoriesView() {
  return (
    <Container className={PAGE_PADDING_CLASS}>
      <CategoriesIntro />
      <Delayed>
        <CategoriesSkeleton />
      </Delayed>
    </Container>
  )
}

export function ServicesView() {
  return (
    <Container className={PAGE_PADDING_CLASS}>
      <ServicesIntro />
      <section aria-labelledby="categorias-servicio-titulo" className={SERVICES_CATEGORIES_SECTION_CLASS}>
        <h2 id="categorias-servicio-titulo" className="ap-index text-ap-ink">
          Categorías
        </h2>
        <Delayed>
          <span className="sr-only" role="status">
            Cargando servicios
          </span>
          <ServiceCategories categories={undefined} />
        </Delayed>
      </section>
    </Container>
  )
}

export function StoresView() {
  return (
    <Container className={PAGE_PADDING_CLASS}>
      <StoresIntro />
      <StoresSearchForm formProps={{ action: '/tiendas', method: 'get' }} />
      <Delayed>
        <StoresListSkeleton />
      </Delayed>
    </Container>
  )
}

/** Contenido de `<div id="app-shell">` para una ruta: marco, cabecera y vista, con un router estático para los enlaces. */
export function ShellDocument({ path, children }: { path: string; children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <ShellFrame pathname={path}>{children}</ShellFrame>
    </MemoryRouter>
  )
}
