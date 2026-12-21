import { TextField } from '@/components/common/form-fields'
import { FormSection } from '@/components/common/form-section'
import { SelectField } from '@/components/common/form-controls'
import type { DraftForm } from '@/lib/use-draft-form'
import type { ProductRow } from '../../../api/types'
import { CopField } from '../../../components/cop-field'
import { CreateListingsEditor, ListingsManager } from '../../../components/product-listings'
import { fieldId, type Values } from '../model'

interface PriceStepProps {
  mode: 'create' | 'edit'
  values: Values
  draft: DraftForm<Values>
  busy: boolean
  rows: ProductRow[]
  first: ProductRow | undefined
  branches: { value: string; label: string }[]
  storeBranches: { value: string; label: string }[]
  changeBranch: (branchId: string) => void
  handleListingRemoved: (branchId: string) => void
}

export function PriceStep({ mode, values, draft, busy, rows, first, branches, storeBranches, changeBranch, handleListingRemoved }: PriceStepProps) {
  if (mode === 'create') {
    return (
      <FormSection id="paso-precio" title="Precio y existencias" description="Elige en qué sucursales está el producto y cuántas unidades hay en cada una." disabled={busy}>
        <CopField
          id={fieldId('price')}
          label="Precio"
          value={values.price}
          onChange={(digits) => draft.set('price', digits)}
          onBlur={() => draft.touch('price')}
          error={draft.errorFor('price')}
          required
          helpHint={branches.length > 1 ? 'Precio general en pesos colombianos, sin decimales. Puedes cambiarlo en cada sucursal.' : 'Precio de venta en pesos colombianos, sin decimales. Ej.: 85.000.'}
        />
        <CreateListingsEditor
          id={fieldId('listings')}
          listings={values.listings}
          branches={branches}
          onChange={(listings) => draft.set('listings', listings)}
          onBlur={() => draft.touch('listings')}
          error={draft.errorFor('listings')}
          disabled={busy}
        />
      </FormSection>
    )
  }
  return (
    <FormSection id="paso-precio" title="Precio y existencias" description="Son propios de cada sucursal." disabled={busy}>
      {branches.length > 1 ? (
        <SelectField
          id={fieldId('branchId')}
          label="Sucursal"
          options={branches}
          value={values.branchId}
          onChange={(event) => changeBranch(event.target.value)}
          onBlur={() => draft.touch('branchId')}
          error={draft.errorFor('branchId')}
          hint="Al cambiar de sucursal verás su precio y sus existencias."
          required
        />
      ) : (
        <p className="text-sm text-ap-muted">
          Sucursal: <strong className="font-semibold text-foreground">{branches[0]?.label ?? 'sin sucursal activa'}</strong>
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <CopField
          id={fieldId('price')}
          label="Precio"
          value={values.price}
          onChange={(digits) => draft.set('price', digits)}
          onBlur={() => draft.touch('price')}
          error={draft.errorFor('price')}
          required
          helpHint="Precio de venta en pesos colombianos, sin decimales. Ej.: 85.000."
        />
        <TextField
          id={fieldId('quantity')}
          label="Existencias"
          inputMode="numeric"
          value={values.quantity}
          onChange={(event) => draft.set('quantity', event.target.value.replace(/\D/g, '').slice(0, 9))}
          onBlur={() => draft.touch('quantity')}
          error={draft.errorFor('quantity')}
          autoComplete="off"
          required
          helpHint="Unidades disponibles hoy en esta sucursal. Con 0 puedes publicar, pero aparecerá como agotado."
        />
      </div>
      {first ? (
        <ListingsManager
          productId={first.id}
          productName={first.name}
          rows={rows}
          branches={storeBranches}
          suggestedPrice={(rows.find((row) => row.branchId === values.branchId) ?? first).price}
          onRemoved={handleListingRemoved}
        />
      ) : null}
    </FormSection>
  )
}
