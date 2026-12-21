import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BadgeCheckIcon, MessageSquareTextIcon, ShieldCheckIcon } from 'lucide-react'
import { Container } from '@/components/common/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { CoverageNotice } from '@/features/location/components/coverage-notice'
import { LocationPicker } from '@/features/location/components/location-picker'
import { useCoverage, useMapArea } from '@/features/location/hooks'
import { SearchBox } from '../components/search/search-box'
import { VehiclePicker, type VehicleValue } from '../components/vehicle-picker'
import { useCapabilities } from '../hooks'
import { setHeroSearchVisible } from '../lib/hero-search-visibility'

/** El mapa (y MapLibre) se descarga aparte y después del primer pintado: no compite con el LCP. */
const CoverageMap = lazy(() => import('@/features/location/components/coverage-map').then((module) => ({ default: module.CoverageMap })))

/** Verdadero cuando el navegador queda libre (o tras un breve plazo en los que no tienen `requestIdleCallback`). */
function useAfterIdle(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const idle = (window as Partial<Window>).requestIdleCallback
    if (idle) {
      const handle = idle.call(window, () => setReady(true), { timeout: 1500 })
      return () => window.cancelIdleCallback(handle)
    }
    const timer = globalThis.setTimeout(() => setReady(true), 300)
    return () => globalThis.clearTimeout(timer)
  }, [])
  return ready
}

function MapPlaceholder() {
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-4 self-start rounded-xl border border-ap-line bg-ap-white p-5 sm:p-6">
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="aspect-[4/3] min-h-60 w-full rounded-lg" />
    </div>
  )
}

function DeferredCoverageMap() {
  const ready = useAfterIdle()
  if (!ready) return <MapPlaceholder />
  return (
    <Suspense fallback={<MapPlaceholder />}>
      <CoverageMap />
    </Suspense>
  )
}

/** Columna de cobertura: el mapa; sin almacenes cerca, el aviso en su lugar; sin ubicación, la invitación encima. */
function CoverageColumn() {
  const area = useMapArea()
  const { status } = useCoverage(area)
  if (status === 'uncovered') return <CoverageNotice variant="panel" area={area} />
  return (
    <div className="flex min-w-0 flex-col gap-3 self-start">
      <CoverageNotice variant="panel" area={area} picker={<LocationPicker tone="light" />} />
      <DeferredCoverageMap />
    </div>
  )
}

const GUARANTEES = [
  { icon: ShieldCheckIcon, label: 'Pago seguro con Wompi' },
  { icon: BadgeCheckIcon, label: 'Almacenes verificados' },
  { icon: MessageSquareTextIcon, label: 'Opiniones reales' },
] as const

/** Avisa a la cabecera si el buscador del hero está a la vista (ella oculta el suyo mientras tanto). */
function useHeroSearchObserver() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setHeroSearchVisible(!!entry?.isIntersecting))
    observer.observe(node)
    return () => {
      observer.disconnect()
      setHeroSearchVisible(true)
    }
  }, [])
  return ref
}

/**
 * Inicio, parte 1 (§3): propuesta, buscador grande, tres garantías, vehículo en línea y, al lado (debajo en
 * móvil), la cobertura real.
 */
export function HomeHero() {
  const capabilities = useCapabilities()
  const [vehicle, setVehicle] = useState<VehicleValue>({})
  const showVehicle = capabilities === undefined || capabilities.filters.has('vehicle')
  const searchRef = useHeroSearchObserver()

  return (
    <section aria-labelledby="hero-title" className="border-b border-ap-line bg-ap-paper">
      <Container className="py-8 lg:py-12">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
          <div className="flex min-w-0 flex-col gap-5">
            <h1 id="hero-title" className="max-w-2xl text-display text-ap-graphite">
              Repuestos y servicios para tu carro, cerca de ti.
            </h1>
            <div ref={searchRef} className="max-w-2xl">
              <SearchBox size="lg" vehicle={vehicle} />
            </div>
            <ul className="flex max-w-2xl flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-ap-ink">
              {GUARANTEES.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-2">
                  <Icon className="size-4 shrink-0 text-ap-graphite" aria-hidden />
                  {label}
                </li>
              ))}
            </ul>

            {showVehicle ? (
              <fieldset className="max-w-2xl min-w-0">
                <legend className="mb-2 text-sm font-semibold text-ap-ink">¿Qué carro tienes?</legend>
                <VehiclePicker
                  value={vehicle}
                  onChange={setVehicle}
                  className="grid-cols-1 sm:grid-cols-3 [&_[data-slot=select-trigger]]:h-11 [&_label]:text-xs [&_label]:font-normal [&_label]:text-ap-muted"
                />
              </fieldset>
            ) : null}
          </div>
          <CoverageColumn />
        </div>
      </Container>
    </section>
  )
}
