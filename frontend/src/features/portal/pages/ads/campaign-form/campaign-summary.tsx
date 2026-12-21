import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { formatCOP, pluralize } from '@/lib/format'
import type { AdPlacement } from '../../../api/ads-api'
import { formatDay, NO_REFUND_NOTICE, PLACEMENT_LABEL } from '../../../lib/ads'

interface CampaignSummaryProps {
  productCount: number
  startsOn: string
  endsOn: string
  days: number
  total: number
  placementCount: number
  perPlacement: { placement: AdPlacement; price: number }[]
  editable: boolean
  pending: boolean
  listPath: string
  onPay: () => void
}

export function CampaignSummary({ productCount, startsOn, endsOn, days, total, placementCount, perPlacement, editable, pending, listPath, onPay }: CampaignSummaryProps) {
  return (
  <aside aria-labelledby="ad-summary-title" className="flex flex-col gap-4 border-t-2 border-ap-graphite pt-4 lg:sticky lg:top-20">
    <h2 id="ad-summary-title" className="text-block-title text-ap-ink">
      Resumen y total
    </h2>
    <dl className="flex flex-col gap-2 text-sm">
      <div className="flex justify-between gap-3">
        <dt className="text-ap-muted">Productos</dt>
        <dd className="ap-num text-ap-ink">{pluralize(productCount, 'producto', 'productos')}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-ap-muted">Vigencia</dt>
        <dd className="text-right text-ap-ink">
          {days > 0 ? `${formatDay(startsOn)} al ${formatDay(endsOn)}` : '—'}
        </dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-ap-muted">Días</dt>
        <dd className="ap-num text-ap-ink">{days > 0 ? days : '—'}</dd>
      </div>
    </dl>
    {perPlacement.length > 0 && days > 0 ? (
      <ul className="flex flex-col gap-1.5 border-t border-ap-line pt-3 text-sm">
        {perPlacement.map(({ placement, price }) => (
          <li key={placement} className="flex justify-between gap-3">
            <span className="text-ap-muted">
              {PLACEMENT_LABEL[placement]} · {formatCOP(price)} × {days}
            </span>
            <span className="ap-num shrink-0 text-ap-ink">{formatCOP(price * days)}</span>
          </li>
        ))}
      </ul>
    ) : null}
    <div className="flex items-baseline justify-between gap-3 border-t border-ap-line pt-3">
      <span className="font-semibold text-ap-ink">Total a pagar</span>
      <span className="ap-price text-xl text-ap-ink" aria-live="polite">
        {days > 0 && placementCount > 0 ? formatCOP(total) : '—'}
      </span>
    </div>
    <p className="text-xs text-ap-muted">Cálculo de referencia: el total final lo confirma Autopartco al guardar y es el que cobra Wompi.</p>
    <p className="rounded-md border border-ap-warning/40 bg-ap-warning-soft p-3 text-xs text-ap-ink">{NO_REFUND_NOTICE}</p>
    {editable ? (
      <div className="flex flex-col gap-2">
        <Button type="button" className="h-11 w-full" loading={pending} loadingText="Guardando…" onClick={() => onPay()}>
          Guardar y pagar
        </Button>
        <Button type="submit" variant="outline" className="h-11 w-full" loading={pending}>
          Guardar borrador
        </Button>
      </div>
    ) : null}
    <Button variant="ghost" className="h-11 w-full" nativeButton={false} render={<Link to={listPath} />}>
      Volver a campañas
    </Button>
  </aside>
  )
}
