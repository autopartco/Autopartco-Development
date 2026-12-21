import type { ReactNode } from 'react'
import { FormSection } from '@/components/common/form-section'
import { SmartImage } from '@/components/common/smart-image'
import { StatusBadge, StockBadge } from '@/components/common/status-badge'
import { formatCOP, formatNumber } from '@/lib/format'
import { ChecklistDetail } from '../../../components/publish-checklist'
import { thumbOf, type GalleryItem } from '../../../lib/product-gallery'
import { ruleLabel } from '../../../lib/vehicle-rules'
import type { StepId, buildChecklist } from '../../../lib/publish-checklist'
import type { Values } from '../model'

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 first:pt-0 sm:flex-row sm:gap-4">
      <dt className="shrink-0 text-sm text-ap-muted sm:w-36">{label}</dt>
      <dd className="min-w-0 text-sm font-medium text-ap-ink">{children}</dd>
    </div>
  )
}

interface ReviewStepProps {
  mode: 'create' | 'edit'
  values: Values
  busy: boolean
  checklist: ReturnType<typeof buildChecklist>
  branches: { value: string; label: string }[]
  categoryOptions: { value: string; label: string }[]
  manufacturerName: string
  mainItem: GalleryItem | undefined
  goTo: (step: StepId) => void
}

export function ReviewStep({ mode, values, busy, checklist, branches, categoryOptions, manufacturerName, mainItem, goTo }: ReviewStepProps) {
  return (
    <FormSection id="paso-revision" title="Revisión" description="Comprueba el resumen. Al final eliges si lo guardas como borrador o lo publicas." disabled={busy}>
      <ChecklistDetail items={checklist} onGoTo={(target) => goTo(target)} />
      <div className="flex flex-col gap-4 border-t border-ap-line-strong pt-4 sm:flex-row">
        {mainItem ? (
          <SmartImage
            src={thumbOf(mainItem)}
            alt={`Imagen principal de ${values.name || 'el producto'}`}
            width={160}
            height={160}
            frameClassName="aspect-square w-full shrink-0 rounded-md sm:w-40"
          />
        ) : (
          <div className="grid aspect-square w-full shrink-0 place-items-center rounded-md bg-ap-paper p-3 text-center text-xs text-ap-muted sm:w-40">Imagen no disponible</div>
        )}
        <dl className="flex min-w-0 flex-1 flex-col divide-y divide-ap-line">
          <SummaryRow label="Producto">{values.name.trim() || <span className="text-ap-danger">Falta el nombre</span>}</SummaryRow>
          <SummaryRow label="Fabricante">
            {manufacturerName ? (
              <span className="flex flex-wrap items-center gap-2">
                {manufacturerName}
                {values.newManufacturerName ? <StatusBadge tone="info">Nuevo · pendiente de revisión</StatusBadge> : null}
              </span>
            ) : (
              <span className="text-ap-danger">Falta el fabricante</span>
            )}
          </SummaryRow>
          <SummaryRow label="Categoría">{categoryOptions.find((item) => item.value === values.categoryId)?.label ?? <span className="text-ap-danger">Falta la categoría</span>}</SummaryRow>
          <SummaryRow label="Precio">{values.price ? formatCOP(Number(values.price)) : <span className="text-ap-danger">Falta el precio</span>}</SummaryRow>
          {mode === 'create' ? (
            <SummaryRow label={values.listings.length > 1 ? 'Sucursales' : 'Sucursal'}>
              <ul className="flex flex-col gap-1">
                {values.listings.map((listing) => (
                  <li key={listing.key} className="flex flex-wrap items-center gap-2">
                    <span>{branches.find((item) => item.value === listing.branchId)?.label ?? <span className="text-ap-danger">Falta la sucursal</span>}</span>
                    <span className="text-ap-muted">·</span>
                    {listing.quantity ? (
                      <>
                        {`${formatNumber(Number(listing.quantity))} u.`}
                        <StockBadge quantity={Number(listing.quantity)} />
                      </>
                    ) : (
                      <span className="text-ap-danger">Faltan las existencias</span>
                    )}
                    {listing.price ? <span className="text-ap-muted">· {formatCOP(Number(listing.price))}</span> : null}
                  </li>
                ))}
              </ul>
            </SummaryRow>
          ) : (
            <>
              <SummaryRow label="Existencias">
                <span className="flex flex-wrap items-center gap-2">
                  {values.quantity ? `${formatNumber(Number(values.quantity))} u.` : '—'}
                  {values.quantity ? <StockBadge quantity={Number(values.quantity)} /> : null}
                </span>
              </SummaryRow>
              <SummaryRow label="Sucursal">{branches.find((item) => item.value === values.branchId)?.label ?? '—'}</SummaryRow>
            </>
          )}
          <SummaryRow label="Vehículos">
            {values.universal ? (
              <StatusBadge tone="info">Universal</StatusBadge>
            ) : values.vehicleRules.length === 0 ? (
              'Ninguno todavía'
            ) : (
              <ul className="flex flex-col gap-0.5">
                {values.vehicleRules.slice(0, 6).map((rule) => (
                  <li key={`${rule.makeId}:${rule.modelId}:${rule.versionId}`}>{ruleLabel(rule)}</li>
                ))}
                {values.vehicleRules.length > 6 ? <li className="text-ap-muted">y {values.vehicleRules.length - 6} más</li> : null}
              </ul>
            )}
          </SummaryRow>
          <SummaryRow label="Imágenes">{values.gallery.length === 0 ? 'Ninguna todavía' : `${values.gallery.length} (${values.gallery.filter((item) => item.kind === 'new').length} nuevas)`}</SummaryRow>
        </dl>
      </div>
    </FormSection>
  )
}
