import { FormSection } from '@/components/common/form-section'
import { HelpHint } from '@/components/common/help-hint'
import { Checkbox } from '@/components/ui/checkbox'
import type { DraftForm } from '@/lib/use-draft-form'
import { VehicleRulesPicker } from '../../../components/vehicle-rules-picker'
import { fieldId, type Values } from '../model'

interface VehiclesStepProps {
  values: Values
  draft: DraftForm<Values>
  busy: boolean
  ruleErrors: Record<number, string>
  onClearRuleErrors: () => void
}

export function VehiclesStep({ values, draft, busy, ruleErrors, onClearRuleErrors }: VehiclesStepProps) {
  return (
    <FormSection
      id="paso-vehiculos"
      title="Compatibilidad"
      description="Marca → modelo → versión. «Todos los modelos» (o «todas las versiones») significa que sirve para cualquiera de esa marca, incluidos los que se agreguen después."
      disabled={busy}
    >
      <div className="flex items-center gap-1 border-y border-ap-line py-2">
        <label htmlFor={fieldId('universal')} className="flex min-h-9 cursor-pointer items-center gap-3 text-sm font-medium pointer-coarse:min-h-11">
          <Checkbox
            id={fieldId('universal')}
            checked={values.universal}
            onCheckedChange={(checked) => {
              onClearRuleErrors()
              draft.set('universal', checked === true)
            }}
            disabled={busy}
          />
          Este producto no depende del vehículo (universal)
        </label>
        <HelpHint label="Ayuda: producto universal">Aceites, herramientas, accesorios… se muestra en cualquier búsqueda por vehículo.</HelpHint>
      </div>
      {values.universal ? (
        <p role="status" className="text-sm text-ap-muted">
          Se publicará como universal y no se enviarán reglas de vehículo.
          {values.vehicleRules.length > 0 ? ` Conservamos las ${values.vehicleRules.length} que escribiste por si desactivas la opción.` : ''}
        </p>
      ) : (
        <>
          <VehicleRulesPicker
            id={fieldId('vehicleRules')}
            value={values.vehicleRules}
            onChange={(rules) => {
              onClearRuleErrors()
              draft.set('vehicleRules', rules)
            }}
            onBlur={() => draft.touch('vehicleRules')}
            error={draft.errorFor('vehicleRules')}
            ruleErrors={ruleErrors}
            disabled={busy}
          />
          <p className="text-sm text-ap-muted">Puedes guardar un borrador sin vehículos, pero para publicar necesitas al menos uno o marcar el producto como universal.</p>
        </>
      )}
    </FormSection>
  )
}
