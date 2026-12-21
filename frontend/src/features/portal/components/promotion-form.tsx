import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { FormAlert, TextField } from '@/components/common/form-fields'
import { UnsavedChangesDialog } from '@/components/common/unsaved-changes-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ApiError } from '@/lib/api'
import { useAsync } from '@/lib/use-async'
import { useDraftForm } from '@/lib/use-draft-form'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { useUnsavedChanges } from '@/lib/use-unsaved-changes'
import type { Promotion, PromotionAttributeOperator, PromotionAudience, PromotionDiscountType, PromotionInput, PromotionTargetType } from '../api/promotion-types'
import { actionErrorMessage } from '@/lib/errors'
import { focusById } from '../lib/forms'
import type { PromotionConfig } from '../lib/promotion-config'
import { AUDIENCE_HINT, AUDIENCE_LABEL, TARGET_LABEL } from '../lib/promotions'
import { SelectField } from '@/components/common/form-controls'
import { FIELDS, NEEDS_ID, buildInput, fieldId, isServiceTarget, makeValidate, valuesOf, type Values } from './promotion-form-model'

interface PromotionFormProps {
  config: PromotionConfig
  promotion: Promotion | undefined
  initialAudience: PromotionAudience | undefined
  onDone: () => void
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}

export function PromotionForm({ config, promotion, initialAudience, onDone, onCancel, onDirtyChange }: PromotionFormProps) {
  const options = useAsync(`${config.cacheKey}:targets`, config.loadTargetOptions)
  const draft = useDraftForm<Values>({ initial: valuesOf(promotion, config, initialAudience), validate: makeValidate(config) })
  const { values } = draft
  const submit = useSubmitOnce(async (input: PromotionInput) => {
    if (promotion) await config.service.update(config.storeId, promotion.id, input)
    else await config.service.create(config.storeId, input)
  })
  const pending = submit.pending
  const blocker = useUnsavedChanges(draft.isDirty && !pending)
  const [formError, setFormError] = useState<string>()
  const alertRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    onDirtyChange(draft.isDirty && !pending)
    return () => onDirtyChange(false)
  }, [draft.isDirty, pending, onDirtyChange])

  const bind = (field: keyof Values & string) => ({
    id: fieldId(field),
    error: draft.errorFor(field),
    onBlur: () => draft.touch(field),
  })
  const text = (field: 'name' | 'attributeKey' | 'attributeValue' | 'discountValue' | 'startsAt' | 'endsAt') => ({
    ...bind(field),
    value: values[field],
    onChange: (event: { target: { value: string } }) => draft.set(field, event.target.value),
  })

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(undefined)
    const check = draft.validateAll()
    if (!check.valid) {
      focusById(check.firstInvalid ? fieldId(check.firstInvalid) : undefined)
      return
    }
    // ÚNICA escritura: crear o actualizar al pulsar el botón final.
    const result = await submit.run(buildInput(values))
    if (result.status === 'ok') {
      draft.markSaved()
      onDirtyChange(false)
      config.invalidate()
      toast.success(promotion ? 'Promoción actualizada.' : 'Promoción creada.')
      onDone()
    } else if (result.status === 'error') {
      const error = result.error
      if (error instanceof ApiError && error.code === 'SELLER_PLAN_FEATURE_UNAVAILABLE' && values.audience === 'PLATFORM_FREQUENT') {
        draft.setServerErrors({ audience: 'Tu plan no incluye Reportes avanzados. Elige otra audiencia.' })
        config.promptUpgrade?.(error)
        requestAnimationFrame(() => focusById(fieldId('audience')))
        return
      }
      if (config.promptUpgrade?.(error)) return
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
        draft.setServerErrors(error.fieldErrors)
        const first = FIELDS.find((field) => error.fieldErrors[field])
        if (first) requestAnimationFrame(() => focusById(fieldId(first)))
      }
      setFormError(actionErrorMessage(error, 'No pudimos guardar la promoción. Inténtalo de nuevo.'))
      requestAnimationFrame(() => alertRef.current?.focus())
    }
  }

  const targetTypes = promotion && !config.targetTypes.includes(promotion.targetType) ? [...config.targetTypes, promotion.targetType] : config.targetTypes
  const idOptions =
    values.targetType === 'PRODUCT'
      ? options.data?.products
      : values.targetType === 'CATEGORY'
        ? options.data?.categories
        : values.targetType === 'MANUFACTURER'
          ? options.data?.manufacturers
          : values.targetType === 'SERVICE'
            ? options.data?.services
            : undefined
  const idLabel = values.targetType === 'PRODUCT' ? 'Producto' : values.targetType === 'CATEGORY' ? 'Categoría' : values.targetType === 'SERVICE' ? 'Servicio' : 'Marca'
  const lockedAudience = isServiceTarget(values.targetType)
  const audienceBlocked = (audience: PromotionAudience) => audience === 'PLATFORM_FREQUENT' && !config.platformAudienceAllowed

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className="flex min-h-0 flex-1 flex-col" aria-busy={pending || undefined}>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
        {formError ? (
          <FormAlert ref={alertRef} title="No se guardó la promoción">
            {formError}
          </FormAlert>
        ) : null}
        <TextField {...text('name')} label="Nombre" maxLength={120} autoComplete="off" required hint="Lo verán tus clientes junto al precio. Ej.: Semana del mecánico." />

        <SelectField
          {...bind('audience')}
          label="¿Quién ve este precio?"
          value={lockedAudience ? 'ALL' : values.audience}
          disabled={lockedAudience}
          onChange={(event) => draft.set('audience', event.target.value as PromotionAudience)}
          options={config.audiences.map((audience) => ({
            value: audience,
            label: audienceBlocked(audience) ? `${AUDIENCE_LABEL[audience]} (requiere Reportes avanzados)` : AUDIENCE_LABEL[audience],
            disabled: audienceBlocked(audience),
          }))}
          hint={
            <>
              {lockedAudience ? 'Las promociones de servicios las ve cualquier persona: no se segmentan por audiencia.' : AUDIENCE_HINT[values.audience]}
              {!config.platformAudienceAllowed && config.audiences.includes('PLATFORM_FREQUENT') ? (
                <>
                  {' '}
                  «Clientes frecuentes de Autopartco» no está disponible porque tu plan no incluye Reportes avanzados.
                  {config.plansPath ? (
                    <>
                      {' '}
                      <Link to={config.plansPath} className="font-semibold underline underline-offset-4">
                        Ver planes
                      </Link>
                      .
                    </>
                  ) : null}
                </>
              ) : null}
            </>
          }
        />

        <SelectField
          {...bind('targetType')}
          label="¿A qué se aplica?"
          value={values.targetType}
          onChange={(event) => draft.patch({ targetType: event.target.value as PromotionTargetType, targetId: '', targetKey: '' })}
          options={targetTypes.map((type) => ({ value: type, label: TARGET_LABEL[type] }))}
        />
        {NEEDS_ID.includes(values.targetType) ? (
          <SelectField
            {...bind('targetId')}
            label={idLabel}
            value={values.targetId}
            onChange={(event) => draft.set('targetId', event.target.value)}
            placeholder={idOptions ? 'Elige una opción' : 'Cargando opciones…'}
            options={[
              ...(idOptions ?? []).map((option) => ({ value: option.id, label: option.label })),
              // Destino que ya no aparece en la lista (p. ej. producto retirado): se conserva para poder editar el resto.
              ...(values.targetId && !(idOptions ?? []).some((option) => option.id === values.targetId) ? [{ value: values.targetId, label: 'Destino actual' }] : []),
            ]}
            disabled={idOptions === undefined && options.status !== 'error'}
            hint={options.status === 'error' ? 'No pudimos cargar las opciones. Cierra el panel y vuelve a abrirlo.' : undefined}
          />
        ) : null}
        {values.targetType === 'SERVICE_CATEGORY' ? (
          <SelectField
            {...bind('targetKey')}
            label="Categoría de servicios"
            value={values.targetKey}
            onChange={(event) => draft.set('targetKey', event.target.value)}
            placeholder={options.data?.serviceCategories ? 'Elige una categoría' : 'Cargando opciones…'}
            options={(options.data?.serviceCategories ?? []).map((option) => ({ value: option.id, label: option.label }))}
            disabled={options.data?.serviceCategories === undefined && options.status !== 'error'}
            hint={options.status === 'error' ? 'No pudimos cargar las opciones. Cierra el panel y vuelve a abrirlo.' : undefined}
          />
        ) : null}
        {values.targetType === 'ATTRIBUTE' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField {...text('attributeKey')} label="Atributo" maxLength={100} autoComplete="off" required hint="Ej.: Posición." />
            <SelectField
              id={fieldId('attributeOperator')}
              label="Condición"
              value={values.attributeOperator}
              onChange={(event) => draft.set('attributeOperator', event.target.value as PromotionAttributeOperator)}
              options={[
                { value: 'EQUALS', label: 'Es igual a' },
                { value: 'CONTAINS', label: 'Contiene' },
              ]}
            />
            <TextField {...text('attributeValue')} label="Valor" maxLength={255} autoComplete="off" required containerClassName="sm:col-span-2" hint="Ej.: Delantera." />
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id={fieldId('discountType')}
            label="Tipo de descuento"
            value={values.discountType}
            onChange={(event) => draft.set('discountType', event.target.value as PromotionDiscountType)}
            options={[
              { value: 'PERCENTAGE', label: 'Porcentaje (%)' },
              { value: 'FIXED_AMOUNT', label: 'Monto fijo (COP)' },
            ]}
          />
          <TextField
            {...text('discountValue')}
            label={values.discountType === 'PERCENTAGE' ? 'Descuento (%)' : 'Descuento (COP)'}
            inputMode="decimal"
            autoComplete="off"
            required
            hint={values.discountType === 'PERCENTAGE' ? 'Entre 1 y 100.' : 'Se descuenta de cada unidad.'}
          />
          <TextField {...text('startsAt')} type="datetime-local" label="Empieza" required />
          <TextField {...text('endsAt')} type="datetime-local" label="Termina" required />
        </div>

        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-ap-line bg-ap-paper p-3 text-sm">
          <Checkbox checked={values.enabled} onCheckedChange={(checked) => draft.set('enabled', checked === true)} className="mt-0.5" />
          <span>
            <span className="block font-semibold">Promoción activa</span>
            <span className="text-ap-muted">Si la pausas, el descuento no se aplica aunque esté dentro de las fechas.</span>
          </span>
        </label>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-border p-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" className="h-11 px-5" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" className="h-11 px-5" loading={pending} loadingText="Guardando…">
          {promotion ? 'Guardar cambios' : 'Crear promoción'}
        </Button>
      </div>
      <UnsavedChangesDialog blocker={blocker} />
    </form>
  )
}