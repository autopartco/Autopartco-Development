import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import type { CoverageInfo, MapArea } from '../api/types'
import { useCoverage } from '../hooks'
import { citiesSummary, coveragePoint } from '../lib/coverage'
import { formatKm } from '../lib/geo'
import { WaitlistDialog } from './waitlist-dialog'

type Variant = 'inline' | 'panel' | 'empty'

function NearestLine({ info }: { info: CoverageInfo }) {
  const nearest = info.point?.nearest
  if (!nearest) return null
  return (
    <p className="text-sm text-ap-muted">
      El más cercano está en {nearest.city}, a <span className="font-mono text-ap-ink">{formatKm(nearest.distanceKm)}</span>.
    </p>
  )
}

/**
 * Aviso de cobertura del área elegida (v2.19). `inline` (selector): una línea si no hay almacenes cerca.
 * `panel` (inicio): reemplaza el mapa si no hay almacenes cerca; sin ubicación, invita a elegir ciudad.
 * `empty` (búsqueda con radio y sin resultados): reemplaza el vacío y ofrece quitar el radio.
 * Con cobertura, o mientras carga, no muestra nada.
 */
export function CoverageNotice({
  variant,
  area,
  onClearRadius,
  onRequestWaitlist,
  picker,
}: {
  variant: Variant
  area: MapArea
  onClearRadius?: () => void
  /** Solo `inline`: quien muestra el aviso abre el diálogo (p. ej. fuera de un popover que se cierra). */
  onRequestWaitlist?: () => void
  /** Solo `panel` sin ubicación: el selector de ubicación que acompaña la invitación. */
  picker?: ReactNode
}) {
  const { status, info } = useCoverage(area)
  const [waitlistOpen, setWaitlistOpen] = useState(false)
  const point = coveragePoint(area)

  if (status === 'unknown') {
    // Solo sin punto (Colombia o un departamento): con punto, `unknown` es «cargando» y no se invita.
    if (variant !== 'panel' || !picker || point) return null
    const cities = citiesSummary(info)
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-ap-line bg-ap-white px-5 py-3">
        <p className="text-sm text-ap-ink">
          {cities ? <>Hoy hay almacenes en {cities}. </> : null}
          <strong className="font-semibold">¿Dónde estás?</strong>
        </p>
        {picker}
      </div>
    )
  }
  if (status !== 'uncovered' || !info || !point) return null

  const waitlist = (
    <WaitlistDialog open={waitlistOpen} onOpenChange={setWaitlistOpen} placeLabel={area.label} point={point} />
  )

  if (variant === 'inline') {
    return (
      <>
        <p className="text-sm text-ap-muted">
          Aún no hay almacenes cerca de {area.label}.{' '}
          <Button
            variant="link"
            className="h-auto p-0 align-baseline"
            onClick={() => (onRequestWaitlist ? onRequestWaitlist() : setWaitlistOpen(true))}
          >
            Avísame
          </Button>
        </p>
        {onRequestWaitlist ? null : waitlist}
      </>
    )
  }

  const title = `Aún no hay almacenes Autopartco cerca de ${area.label}`

  if (variant === 'empty') {
    return (
      <div role="status" className="flex flex-col items-start gap-3 py-6">
        <h2 className="text-block-title text-ap-ink">{title}</h2>
        <NearestLine info={info} />
        <div className="flex flex-wrap gap-3">
          {onClearRadius ? (
            <Button className="h-11 px-4" onClick={onClearRadius}>
              Ver resultados en todo el país
            </Button>
          ) : null}
          <Button variant="outline" className="h-11 px-4" onClick={() => setWaitlistOpen(true)}>
            Avísame cuando lleguen
          </Button>
        </div>
        {waitlist}
      </div>
    )
  }

  return (
    <section
      aria-labelledby="cobertura-titulo"
      className="flex min-w-0 flex-col gap-4 self-start rounded-xl border border-ap-line bg-ap-white p-5 sm:p-6"
    >
      <h2 id="cobertura-titulo" className="text-block-title text-ap-ink">
        {title}
      </h2>
      <NearestLine info={info} />
      <div className="flex flex-wrap gap-3">
        <Button className="h-11 px-4" onClick={() => setWaitlistOpen(true)}>
          Avísame cuando lleguen
        </Button>
        <Button variant="outline" className="h-11 px-4" nativeButton={false} render={<Link to="/buscar" />}>
          Explorar el catálogo
        </Button>
      </div>
      <Link
        to="/vender/registro"
        className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline"
      >
        ¿Tienes un almacén o taller? Regístralo
      </Link>
      {waitlist}
    </section>
  )
}
