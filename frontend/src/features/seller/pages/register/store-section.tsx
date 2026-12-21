import { TextField } from '@/components/common/form-fields'
import { SelectField } from '@/components/common/form-controls'
import type { FieldErrors } from '@/features/auth/lib/validation'
import { BUSINESS_TYPE_OPTIONS, storeId } from './constants'
import { Section } from './layout'

export function StoreSection({ storeErrors }: { storeErrors: FieldErrors }) {
  return (
      <Section title="Tu almacén">
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            id={storeId('businessName')}
            name={storeId('businessName')}
            label="Nombre del almacén"
            autoComplete="organization"
            maxLength={255}
            required
            error={storeErrors.businessName}
            containerClassName="sm:col-span-2"
          />
          <TextField
            id={storeId('nit')}
            name={storeId('nit')}
            label="NIT"
            hint="Como aparece en el RUT."
            autoComplete="off"
            maxLength={20}
            required
            error={storeErrors.nit}
          />
          <TextField
            id={storeId('businessEmail')}
            name={storeId('businessEmail')}
            type="email"
            label="Correo del almacén"
            autoComplete="email"
            inputMode="email"
            maxLength={200}
            required
            error={storeErrors.businessEmail}
          />
          <SelectField
            id={storeId('businessType')}
            name={storeId('businessType')}
            label="Tipo de negocio"
            hint="Qué ofrece tu almacén. Lo puedes cambiar después en «Tienda»."
            defaultValue="PARTS"
            options={BUSINESS_TYPE_OPTIONS}
            error={storeErrors.businessType}
            containerClassName="sm:col-span-2"
          />
        </div>
      </Section>
  )
}
