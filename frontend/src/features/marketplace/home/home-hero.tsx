import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { CoverageNotice } from '@/features/location/components/coverage-notice'
import { LocationPicker } from '@/features/location/components/location-picker'
import { useCoverage, useMapArea } from '@/features/location/hooks'
import { SearchBox } from '../components/search/search-box'
import { VehiclePicker, type VehicleValue } from '../components/vehicle-picker'
import { useCapabilities } from '../hooks'
import { setHeroSearchVisible } from '../lib/hero-search-visibility'
import { HERO_ASIDE_CLASS, HERO_VEHICLE_GRID_CLASS, HomeHeroLayout, MapPlaceholder } from './home-hero-layout'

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
    <div className={HERO_ASIDE_CLASS}>
      <CoverageNotice variant="panel" area={area} picker={<LocationPicker tone="light" />} />
      <DeferredCoverageMap />
    </div>
  )
}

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
 * móvil), la cobertura real. La composición está en `HomeHeroLayout`, compartida con la carcasa del build.
 */
export function HomeHero() {
  const capabilities = useCapabilities()
  const [vehicle, setVehicle] = useState<VehicleValue>({})
  const showVehicle = capabilities === undefined || capabilities.filters.has('vehicle')
  const searchRef = useHeroSearchObserver()

  return (
    <HomeHeroLayout
      searchRef={searchRef}
      search={<SearchBox size="lg" vehicle={vehicle} />}
      vehicle={showVehicle ? <VehiclePicker value={vehicle} onChange={setVehicle} className={HERO_VEHICLE_GRID_CLASS} /> : undefined}
      aside={<CoverageColumn />}
    />
  )
}
