import { useParams } from 'react-router'
import { FormAlert, TextField } from '@/components/common/form-fields'
import { FormSection } from '@/components/common/form-section'
import { TextAreaField } from '@/components/common/form-controls'
import { PageHeader } from '@/components/common/workspace-header'
import { formatCOP } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { adsApi, type AdCampaign, type AdPlacementPrice } from '../../api/ads-api'
import { QueryBoundary } from '../../components/query-boundary'
import { usePortal } from '../../context'
import { campaignStatusView, PLACEMENT_HINT, PLACEMENT_LABEL, PLACEMENT_ORDER } from '../../lib/ads'
import { humanizeCode } from '../../lib/labels'
import { CampaignSummary } from './campaign-form/campaign-summary'
import { CheckList } from './campaign-form/check-list'
import { MAX_DAYS, MAX_PRODUCTS, MAX_START_AHEAD_DAYS, toggle } from './campaign-form/model'
import { useCampaignForm } from './campaign-form/use-campaign-form'

interface FormProps {
  storeId: string
  campaign?: AdCampaign
  prices: AdPlacementPrice[]
}

function CampaignForm({ storeId, campaign, prices }: FormProps) {
  const {
    listPath, products, options, makes, minStart, maxStart,
    name, setName, productIds, setProductIds, placements, setPlacements, startsOn, setStartsOn, endsOn, setEndsOn,
    keywords, setKeywords, categoryIds, setCategoryIds, makeIds, setMakeIds, productFilter, setProductFilter,
    errors, formError, alertRef, publishable, visibleProducts, days, total, activePrices, editable, storeOnly,
    submit, onSubmit, pending, perPlacement,
  } = useCampaignForm({ storeId, campaign, prices })

  return (
    <form noValidate onSubmit={onSubmit} aria-busy={pending || undefined} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="flex min-w-0 flex-col gap-8">
        {formError ? (
          <FormAlert ref={alertRef} title="No se guardó la campaña">
            {formError}
          </FormAlert>
        ) : null}
        {!editable && campaign ? (
          <FormAlert tone="info" title={`Esta campaña está en estado «${campaignStatusView(campaign).label}»`}>
            Solo se pueden editar los borradores. Vuelve a la lista para pausarla, cancelarla o ver sus estadísticas.
          </FormAlert>
        ) : null}

        <FormSection title="Campaña" description="El nombre es solo para ti; los compradores no lo ven." disabled={!editable || pending}>
          <TextField
            id="ad-name"
            label="Nombre"
            value={name}
            maxLength={80}
            autoComplete="off"
            error={errors.name}
            onChange={(event) => setName(event.target.value)}
          />
        </FormSection>

        <FormSection
          title="Productos"
          description={`Solo aparecen tus productos publicados. Elige de 1 a ${MAX_PRODUCTS}; llevan la etiqueta «Patrocinado».`}
          aside={<span className="ap-ref text-ap-muted">{productIds.length} de {MAX_PRODUCTS}</span>}
          disabled={!editable || pending}
        >
          <TextField
            id="ad-product-filter"
            label="Buscar producto"
            type="search"
            value={productFilter}
            autoComplete="off"
            onChange={(event) => setProductFilter(event.target.value)}
          />
          {storeOnly ? (
            <p className="rounded-md border border-ap-line bg-ap-paper p-3 text-sm text-ap-muted">
              Solo elegiste «Mapa del inicio»: la campaña anuncia tu almacén, no productos. Si sumas otra ubicación, elige aquí los productos.
            </p>
          ) : (
          <QueryBoundary result={products} what="tus productos" keepPrevious>
            {() => (
              <>
                <CheckList
                  legend="Productos publicados"
                  items={visibleProducts}
                  selected={productIds}
                  onToggle={(id) => setProductIds((current) => toggle(current, id))}
                  empty={publishable.length === 0 ? 'No tienes productos publicados. Publica uno desde Productos para anunciarlo.' : 'Ningún producto coincide con la búsqueda.'}
                  scroll
                />
                {errors.products ? <p className="text-sm font-medium text-ap-danger">{errors.products}</p> : null}
              </>
            )}
          </QueryBoundary>
          )}
        </FormSection>

        <FormSection title="Ubicaciones" description="Pagas la tarifa diaria de cada ubicación por los días que dure la campaña." disabled={!editable || pending}>
          {activePrices.length === 0 ? (
            <p className="rounded-md border border-ap-line bg-ap-paper p-3 text-sm text-ap-muted">No hay ubicaciones disponibles por ahora. Inténtalo más tarde.</p>
          ) : (
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Ubicaciones del anuncio</legend>
              <ul className="flex flex-col divide-y divide-ap-line rounded-md border border-ap-line">
                {PLACEMENT_ORDER.map((placement) => {
                  const price = activePrices.find((candidate) => candidate.placement === placement)
                  if (!price) return null
                  const hintId = `ad-placement-${placement}-hint`
                  return (
                    <li key={placement}>
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-3 hover:bg-ap-paper">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0 accent-ap-graphite"
                          aria-describedby={hintId}
                          checked={placements.includes(placement)}
                          onChange={() => setPlacements((current) => (current.includes(placement) ? current.filter((value) => value !== placement) : [...current, placement]))}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-ap-ink">{PLACEMENT_LABEL[placement]}</span>
                          <span id={hintId} className="block text-xs text-ap-muted">
                            {PLACEMENT_HINT[placement]}
                          </span>
                        </span>
                        <span className="ap-price shrink-0 text-sm text-ap-ink">
                          {formatCOP(price.dailyPrice)}
                          <span className="font-normal text-ap-muted"> / día</span>
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
              {errors.placements ? <p className="text-sm font-medium text-ap-danger">{errors.placements}</p> : null}
            </fieldset>
          )}
        </FormSection>

        <FormSection title="Fechas" description={`Dura de 1 a ${MAX_DAYS} días. Puede empezar hoy o hasta dentro de ${MAX_START_AHEAD_DAYS} días.`} disabled={!editable || pending}>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="ad-starts"
              label="Empieza"
              type="date"
              min={minStart}
              max={maxStart}
              value={startsOn}
              error={errors.startsOn}
              onChange={(event) => setStartsOn(event.target.value)}
            />
            <TextField
              id="ad-ends"
              label="Termina"
              type="date"
              min={startsOn || minStart}
              value={endsOn}
              error={errors.endsOn}
              onChange={(event) => setEndsOn(event.target.value)}
            />
          </div>
        </FormSection>

        {storeOnly ? null : (
        <FormSection
          title="Segmentación"
          description="Opcional. Con segmentación, el anuncio aparece solo cuando la búsqueda, la categoría o el vehículo coinciden. Sin ella, aparece para cualquier comprador."
          disabled={!editable || pending}
        >
          <TextAreaField
            id="ad-keywords"
            label="Palabras clave"
            optional
            hint="Sepáralas con comas, por ejemplo: pastillas de freno, balatas."
            value={keywords}
            onChange={(event) => setKeywords(event.target.value)}
          />
          <QueryBoundary result={options} what="las categorías" keepPrevious>
            {(data) => (
              <CheckList
                legend="Categorías"
                items={data.categories.map((category) => ({ id: category.id, label: humanizeCode(category.code) })).toSorted((a, b) => a.label.localeCompare(b.label, 'es-CO'))}
                selected={categoryIds}
                onToggle={(id) => setCategoryIds((current) => toggle(current, id))}
                empty="No hay categorías disponibles."
                scroll
              />
            )}
          </QueryBoundary>
          <QueryBoundary result={makes} what="las marcas de vehículos" keepPrevious>
            {(data) => (
              <CheckList
                legend="Marcas de vehículo"
                items={data.map((make) => ({ id: make.id, label: make.name }))}
                selected={makeIds}
                onToggle={(id) => setMakeIds((current) => toggle(current, id))}
                empty="No hay marcas disponibles."
                scroll
              />
            )}
          </QueryBoundary>
        </FormSection>
        )}
      </div>

      <CampaignSummary
        productCount={productIds.length}
        startsOn={startsOn}
        endsOn={endsOn}
        days={days}
        total={total}
        placementCount={placements.length}
        perPlacement={perPlacement}
        editable={editable}
        pending={pending}
        listPath={listPath}
        onPay={() => void submit(true)}
      />
    </form>
  )
}

/** `/portal/:storeId/publicidad/nueva` y `/:campaignId/editar`: crea o edita un borrador y lo paga por Wompi. */
export default function PortalAdsCampaignFormPage() {
  const { storeId } = usePortal()
  const { campaignId } = useParams()
  const prices = useAsync(`portal:${storeId}:ads:prices`, () => adsApi.prices(storeId))
  // `null` para una campaña nueva: `QueryBoundary` trata `undefined` como «cargando» y nunca mostraría el formulario.
  const campaign = useAsync(`portal:${storeId}:ads:campaign:${campaignId ?? 'new'}`, async () => (campaignId ? adsApi.get(storeId, campaignId) : null))
  const title = campaignId ? 'Editar campaña' : 'Nueva campaña'

  return (
    <>
      <title>{`${title} | Autopartco`}</title>
      <PageHeader
        title={title}
        help="Verás el total antes de pagar."
        crumbs={[
          { label: 'Publicidad', to: `/portal/${encodeURIComponent(storeId)}/publicidad` },
          { label: title },
        ]}
      />
      <QueryBoundary result={prices} what="las tarifas de publicidad">
        {(priceList) => (
          <QueryBoundary result={campaign} what="la campaña">
            {(data) => <CampaignForm key={data?.id ?? 'new'} storeId={storeId} campaign={data ?? undefined} prices={priceList} />}
          </QueryBoundary>
        )}
      </QueryBoundary>
    </>
  )
}
