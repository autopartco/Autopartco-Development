import { TextField } from '@/components/common/form-fields'
import { FormSection } from '@/components/common/form-section'
import { SelectField, TextAreaField } from '@/components/common/form-controls'
import { Button } from '@/components/ui/button'
import type { DraftForm } from '@/lib/use-draft-form'
import type { StoreManufacturer } from '../../../api/types'
import { ManufacturerCombobox, type ManufacturerChoice } from '../../../components/manufacturer-combobox'
import { fieldId, type Values } from '../model'

interface ProductStepProps {
  values: Values
  draft: DraftForm<Values>
  busy: boolean
  storeId: string
  manufacturers: StoreManufacturer[]
  categoryOptions: { value: string; label: string }[]
  similarServer: { name: string; suggestions: { id: string; name: string }[] } | undefined
  setManufacturer: (choice: ManufacturerChoice) => void
  onPickSuggestion: (id: string) => void
  onConfirmSimilar: () => void
}

export function ProductStep({ values, draft, busy, storeId, manufacturers, categoryOptions, similarServer, setManufacturer, onPickSuggestion, onConfirmSimilar }: ProductStepProps) {
  return (
    <FormSection id="paso-producto" title="Producto" description="Lo básico para que los compradores lo encuentren y lo entiendan." disabled={busy}>
      <TextField
        id={fieldId('name')}
        label="Nombre"
        value={values.name}
        onChange={(event) => draft.set('name', event.target.value)}
        onBlur={() => draft.touch('name')}
        error={draft.errorFor('name')}
        maxLength={200}
        autoComplete="off"
        required
        helpHint="Como lo buscaría un comprador. Ej.: Pastillas de freno delanteras."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <ManufacturerCombobox
          id={fieldId('manufacturerId')}
          storeId={storeId}
          options={manufacturers}
          value={{ id: values.manufacturerId, newName: values.newManufacturerName, confirmed: values.confirmNewManufacturer }}
          onChange={setManufacturer}
          onBlur={() => draft.touch('manufacturerId')}
          error={draft.errorFor('manufacturerId')}
          helpHint="Escribe para buscar. Si no está, agrégalo: solo tu almacén lo ve como opción hasta que un administrador lo apruebe; puedes publicar con él."
          required
          disabled={busy}
        />
        <SelectField
          id={fieldId('categoryId')}
          label="Categoría"
          placeholder="Elige una categoría"
          options={categoryOptions}
          value={values.categoryId}
          onChange={(event) => draft.set('categoryId', event.target.value)}
          onBlur={() => draft.touch('categoryId')}
          error={draft.errorFor('categoryId')}
          required
        />
      </div>
      {similarServer ? (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-ap-warning/40 bg-ap-warning-soft p-4">
          <p className="text-sm font-semibold text-ap-ink">¿Quisiste decir…?</p>
          <p className="text-sm text-ap-muted">
            El servidor encontró fabricantes con un nombre parecido a “{similarServer.name}”. Elige uno para no duplicarlo, o confirma que es distinto.
          </p>
          <div className="flex flex-wrap gap-2">
            {similarServer.suggestions.map((suggestion) => (
              <Button
                key={suggestion.id}
                type="button"
                variant="outline"
                className="h-11 px-4"
                onClick={() => onPickSuggestion(suggestion.id)}
              >
                {suggestion.name}
              </Button>
            ))}
            <Button
              type="button"
              className="h-11 px-4"
              disabled={busy}
              onClick={onConfirmSimilar}
            >
              No, crear “{similarServer.name}” y guardar
            </Button>
          </div>
        </div>
      ) : null}
      <TextAreaField
        id={fieldId('description')}
        label="Descripción"
        value={values.description}
        onChange={(event) => draft.set('description', event.target.value)}
        onBlur={() => draft.touch('description')}
        error={draft.errorFor('description')}
        required
        helpHint="Explícalo como en el mostrador: qué es, material, medidas, posición (delantero/trasero, izquierdo/derecho), garantía y detalles de compatibilidad."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id={fieldId('sku')}
          label="SKU"
          optional
          value={values.sku}
          onChange={(event) => draft.set('sku', event.target.value)}
          onBlur={() => draft.touch('sku')}
          error={draft.errorFor('sku')}
          maxLength={100}
          className="font-mono"
          autoComplete="off"
          hint="Tu código interno para ubicar el producto en tu inventario."
        />
        <TextField
          id={fieldId('partNumber')}
          label="Referencia del fabricante"
          optional
          value={values.partNumber}
          onChange={(event) => draft.set('partNumber', event.target.value)}
          onBlur={() => draft.touch('partNumber')}
          error={draft.errorFor('partNumber')}
          maxLength={50}
          className="font-mono"
          autoComplete="off"
          helpHint="El número de parte que pone el fabricante (OEM o de catálogo); ayuda a encontrar la pieza exacta."
        />
      </div>
    </FormSection>
  )
}
