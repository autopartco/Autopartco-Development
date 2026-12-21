import { Link } from 'react-router'
import { ArrowLeftIcon, ArrowRightIcon, SaveIcon } from 'lucide-react'
import { FormAlert } from '@/components/common/form-fields'
import { Stepper } from '@/components/common/stepper'
import { UnsavedChangesDialog } from '@/components/common/unsaved-changes-dialog'
import { Button } from '@/components/ui/button'
import type { PublishBlocker } from '../../api/types'
import { PublishChecklist } from '../../components/publish-checklist'
import type { StepId } from '../../lib/publish-checklist'
import { STEPS, stepIndex } from './model'
import { ImagesStep } from './steps/images-step'
import { PriceStep } from './steps/price-step'
import { ProductStep } from './steps/product-step'
import { ReviewStep } from './steps/review-step'
import { VehiclesStep } from './steps/vehicles-step'
import { useProductForm, type ProductFormProps } from './use-product-form'

const blockerStep: Record<PublishBlocker['code'], StepId> = { NO_IMAGES: 'imagenes', NO_VEHICLES: 'vehiculos', MANUFACTURER_INVALID: 'producto', SUBSCRIPTION_INACTIVE: 'revision' }

export function ProductForm(props: ProductFormProps) {
  const { mode, rows, branches, storeBranches } = props
  const form = useProductForm(props)
  const {
    base, storeId, values, draft, step, goTo, goNext, goPrevious, requestStep, onFormSubmit, stepStatus, stepDef, blockers, ruleErrors, setRuleErrors,
    similarServer, formError, alertRef, pending, blocker, busy, label, submit, manufacturers, categoryOptions, manufacturerName, setManufacturer,
    pickSuggestion, confirmSimilar, changeBranch, handleListingRemoved, checklist, published, canPublish, mainItem, first,
  } = form

  function renderStep() {
    switch (step) {
      case 'producto':
        return (
          <ProductStep
            values={values}
            draft={draft}
            busy={busy}
            storeId={storeId}
            manufacturers={manufacturers}
            categoryOptions={categoryOptions}
            similarServer={similarServer}
            setManufacturer={setManufacturer}
            onPickSuggestion={pickSuggestion}
            onConfirmSimilar={confirmSimilar}
          />
        )
      case 'vehiculos':
        return <VehiclesStep values={values} draft={draft} busy={busy} ruleErrors={ruleErrors} onClearRuleErrors={() => setRuleErrors({})} />
      case 'precio':
        return (
          <PriceStep
            mode={mode}
            values={values}
            draft={draft}
            busy={busy}
            rows={rows}
            first={first}
            branches={branches}
            storeBranches={storeBranches}
            changeBranch={changeBranch}
            handleListingRemoved={handleListingRemoved}
          />
        )
      case 'imagenes':
        return <ImagesStep values={values} draft={draft} busy={busy} />
      case 'revision':
        return (
          <ReviewStep
            mode={mode}
            values={values}
            busy={busy}
            checklist={checklist}
            branches={branches}
            categoryOptions={categoryOptions}
            manufacturerName={manufacturerName}
            mainItem={mainItem}
            goTo={goTo}
          />
        )
    }
  }

  return (
    <form noValidate onSubmit={onFormSubmit} className="flex max-w-5xl flex-col gap-6" aria-busy={pending || undefined}>
      <Stepper
        steps={STEPS.map((def) => ({ id: def.id, label: def.label, status: stepStatus(def) }))}
        current={step}
        onSelect={(id) => requestStep(id as StepId)}
        label="Pasos para registrar el producto"
      />

      {blockers.length > 0 ? (
        <div ref={alertRef} tabIndex={-1} role="alert" className="flex flex-col gap-2 rounded-md border border-ap-danger/30 bg-ap-danger-soft p-4 text-sm text-ap-ink outline-none">
          <p className="font-semibold text-ap-danger">No se pudo publicar: no se guardó nada. Falta lo siguiente</p>
          <ul className="flex flex-col gap-1.5">
            {blockers.map((item) => (
              <li key={item.code} className="flex flex-wrap items-center gap-2">
                <span>{item.message}</span>
                {item.code === 'SUBSCRIPTION_INACTIVE' ? (
                  <Button type="button" variant="link" size="sm" className="h-8 px-1 pointer-coarse:h-11" nativeButton={false} render={<Link to={`${base}/plan`} />}>
                    Ver mi plan
                  </Button>
                ) : (
                  <Button type="button" variant="link" size="sm" className="h-8 px-1 pointer-coarse:h-11" onClick={() => goTo(blockerStep[item.code])}>
                    Ir al paso
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <div>
            <Button type="button" variant="outline" className="h-11 px-4" loading={busy} onClick={() => void submit(mode === 'create' ? 'draft' : 'save')}>
              {mode === 'create' ? 'Guardar como borrador' : 'Guardar cambios sin publicar'}
            </Button>
          </div>
        </div>
      ) : formError ? (
        <FormAlert ref={alertRef} title="No se guardó el producto">
          {formError}
        </FormAlert>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {step !== 'revision' ? <PublishChecklist items={checklist} onGoTo={(target) => goTo(target)} className="lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1" /> : null}
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">{renderStep()}</div>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t border-ap-line bg-ap-white px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="button" variant="outline" className="h-11 px-4" onClick={goPrevious} disabled={busy || stepIndex(step) === 0}>
          <ArrowLeftIcon aria-hidden />
          Anterior
        </Button>
        {step !== 'revision' ? (
          <Button type="button" className="h-11 px-4" onClick={goNext} disabled={busy}>
            Siguiente
            <ArrowRightIcon aria-hidden />
          </Button>
        ) : null}
        {mode === 'edit' && step !== 'revision' ? (
          <Button type="button" variant="outline" className="h-11 px-4" loading={busy} onClick={() => void submit('save')}>
            <SaveIcon aria-hidden />
            {label('save', 'Guardar cambios')}
          </Button>
        ) : null}
        {step === 'revision' && mode === 'create' ? (
          <>
            <Button type="button" variant="outline" className="h-11 px-4" loading={busy} onClick={() => void submit('draft')}>
              {label('draft', 'Guardar borrador')}
            </Button>
            {canPublish ? (
              <Button type="button" className="h-11 px-4" loading={busy} onClick={() => void submit('publish')}>
                {label('publish', 'Crear y publicar')}
              </Button>
            ) : null}
          </>
        ) : null}
        {step === 'revision' && mode === 'edit' ? (
          <>
            <Button type="button" variant={published || !canPublish ? 'default' : 'outline'} className="h-11 px-4" loading={busy} onClick={() => void submit('save')}>
              {label('save', 'Guardar cambios')}
            </Button>
            {canPublish && !published ? (
              <Button type="button" className="h-11 px-4" loading={busy} onClick={() => void submit('publish')}>
                {label('publish', 'Guardar y publicar')}
              </Button>
            ) : null}
            {canPublish && published ? (
              <Button type="button" variant="outline" className="h-11 px-4" loading={busy} onClick={() => void submit('unpublish')}>
                {label('unpublish', 'Retirar del marketplace')}
              </Button>
            ) : null}
          </>
        ) : null}
        <Button type="button" variant="ghost" className="h-11 px-4 sm:ml-auto" nativeButton={false} render={<Link to={`${base}/productos`} />}>
          Cancelar
        </Button>
      </div>
      <p className="sr-only" role="status">
        Paso {stepIndex(step) + 1} de {STEPS.length}: {stepDef.label}
      </p>
      <UnsavedChangesDialog blocker={blocker} />
    </form>
  )
}
