import type { ReactNode, Ref } from 'react'
import { BadgeCheckIcon, MessageSquareTextIcon, ShieldCheckIcon } from 'lucide-react'
import { Container } from '@/components/common/page-header'
import { Skeleton } from '@/components/ui/skeleton'

export const HOME_DOCUMENT_TITLE = 'Autopartco | Repuestos, servicios y talleres cerca de ti'

/** Clases del selector de vehículo del hero (en la app y en el esqueleto de la carcasa). */
export const HERO_VEHICLE_GRID_CLASS =
  'grid-cols-1 sm:grid-cols-3 [&_[data-slot=select-trigger]]:h-11 [&_label]:text-xs [&_label]:font-normal [&_label]:text-ap-muted'

/** Columna de cobertura (mapa o aviso), al lado del hero desde lg y debajo en móvil. */
export const HERO_ASIDE_CLASS = 'flex min-w-0 flex-col gap-3 self-start'

const GUARANTEES = [
  { icon: ShieldCheckIcon, label: 'Pago seguro con Wompi' },
  { icon: BadgeCheckIcon, label: 'Almacenes verificados' },
  { icon: MessageSquareTextIcon, label: 'Opiniones reales' },
] as const

export function MapPlaceholder() {
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-4 self-start rounded-xl border border-ap-line bg-ap-white p-5 sm:p-6">
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="aspect-[4/3] min-h-60 w-full rounded-lg" />
    </div>
  )
}

interface HomeHeroLayoutProps {
  /** Buscador grande: `SearchBox` en la app, `StaticSearchBox` en la carcasa. */
  search: ReactNode
  searchRef?: Ref<HTMLDivElement>
  /** Selector de vehículo (sin él no se muestra el bloque). */
  vehicle?: ReactNode
  /** Columna de cobertura. */
  aside: ReactNode
}

/**
 * Inicio, parte 1 (§3): propuesta, buscador grande, tres garantías, vehículo en línea y, al lado (debajo en móvil),
 * la cobertura. Solo composición: la usan `HomeHero` (con datos) y la carcasa del build (`src/shell/views.tsx`), así el
 * `<h1>` (elemento LCP de `/`) mide igual en las dos.
 */
export function HomeHeroLayout({ search, searchRef, vehicle, aside }: HomeHeroLayoutProps) {
  return (
    <section aria-labelledby="hero-title" className="border-b border-ap-line bg-ap-paper">
      <Container className="py-8 lg:py-12">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
          <div className="flex min-w-0 flex-col gap-5">
            <h1 id="hero-title" className="max-w-2xl text-display text-ap-graphite">
              Repuestos y servicios para tu carro, cerca de ti.
            </h1>
            <div ref={searchRef} className="max-w-2xl">
              {search}
            </div>
            <ul className="flex max-w-2xl flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-ap-ink">
              {GUARANTEES.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-2">
                  <Icon className="size-4 shrink-0 text-ap-graphite" aria-hidden />
                  {label}
                </li>
              ))}
            </ul>

            {vehicle ? (
              <fieldset className="max-w-2xl min-w-0">
                <legend className="mb-2 text-sm font-semibold text-ap-ink">¿Qué carro tienes?</legend>
                {vehicle}
              </fieldset>
            ) : null}
          </div>
          {aside}
        </div>
      </Container>
    </section>
  )
}
