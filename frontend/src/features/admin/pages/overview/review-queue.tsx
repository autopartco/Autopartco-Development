import { Link } from 'react-router'
import { RotateCwIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatNumber } from '@/lib/format'
import { TONE_TEXT, type ReviewItem } from './helpers'

/**
 * Una fila de «Qué revisar»: cifra a la izquierda, qué pasa y la acción que lo resuelve. Cada fila depende
 * de su propia consulta: carga, error con reintento y valor real son independientes.
 */
function ReviewRow({ item }: { item: ReviewItem }) {
  const { result } = item
  if (result.status === 'error' && result.data === undefined) {
    return (
      <li className="flex flex-col items-start gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <p className="text-sm text-ap-danger">
          <strong className="font-semibold">No pudimos cargar {item.what}.</strong> Reintenta para saber si hay algo por revisar.
        </p>
        <Button variant="outline" className="h-11 px-4" onClick={result.retry}>
          <RotateCwIcon aria-hidden />
          Reintentar
        </Button>
      </li>
    )
  }
  if (result.data === undefined) {
    return (
      <li className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-3 px-3 py-3 sm:px-4" role="status">
        <span className="sr-only">Cargando {item.what}…</span>
        <Skeleton aria-hidden className="ml-auto h-7 w-8" />
        <Skeleton aria-hidden className="h-9 w-2/3" />
      </li>
    )
  }
  return (
    <li className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 px-3 py-3 sm:grid-cols-[4rem_minmax(0,1fr)_auto] sm:px-4">
      <p className={`ap-price text-right text-2xl leading-none ${TONE_TEXT[item.tone]}`} aria-hidden>
        {item.count !== undefined ? formatNumber(item.count) : '—'}
      </p>
      <div className="min-w-0">
        <p className="font-semibold text-ap-ink">
          {item.count !== undefined ? <span className="sr-only">{formatNumber(item.count)} </span> : null}
          {item.title}
        </p>
        <p className="text-sm text-ap-muted">{item.detail}</p>
      </div>
      <Button variant="outline" className="col-span-2 h-11 px-4 sm:col-span-1" nativeButton={false} render={<Link to={item.to} />}>
        {item.cta}
      </Button>
    </li>
  )
}

/** Cola de revisión de la plataforma (§7.4): lo que espera una decisión del administrador, de más a menos urgente. */
export function ReviewQueue({ items, settled }: { items: ReviewItem[]; settled: boolean }) {
  return (
    <section aria-labelledby="revisar-titulo" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <p className="ap-index">Resumen / Pendientes</p>
        <h2 id="revisar-titulo" className="text-block-title text-ap-ink">
          Qué revisar
        </h2>
      </div>
      {settled && items.length === 0 ? (
        <p className="rounded-lg border border-ap-line px-4 py-5 text-sm text-ap-muted">
          <strong className="font-semibold text-ap-ink">Todo al día.</strong> No hay solicitudes de almacenes ni fabricantes sugeridos esperando revisión.
        </p>
      ) : (
        <ul className="divide-y divide-ap-line rounded-lg border border-ap-line">
          {items.map((item) => (
            <ReviewRow key={item.key} item={item} />
          ))}
        </ul>
      )}
    </section>
  )
}
