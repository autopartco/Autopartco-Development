import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { FormAlert } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { AccountFields } from '@/features/auth/components/account-fields'
import { SimulatedNotice } from '@/features/auth/components/auth-shell'
import { UnsavedChangesDialog } from '@/components/common/unsaved-changes-dialog'
import { ACCOUNT_PREFIX, LINK_CLASS } from './constants'
import { DocumentsSection } from './documents-section'
import { Section } from './layout'
import { StoreSection } from './store-section'
import type { FormMode } from './types'
import { useApplicationForm } from './use-application-form'

/**
 * Formulario del almacén. En modo `public` incluye los datos de acceso y llama a
 * `POST /store-applications`; en modo `current-user` usa la cuenta con sesión
 * (`POST /me/store-applications`) y no pide cuenta.
 */
export function ApplicationForm({ mode, notice }: { mode: FormMode; notice?: ReactNode }) {
  const {
    withAccount,
    legalType,
    setLegalType,
    accountErrors,
    storeErrors,
    documentErrors,
    setDocumentErrors,
    legalTypeError,
    formError,
    submitting,
    form,
    blocker,
    alertRef,
    required,
    handleSubmit,
  } = useApplicationForm(mode)

  return (
    <form noValidate onSubmit={handleSubmit} {...form.formProps} className="flex flex-col gap-8" aria-busy={submitting || undefined}>
      {formError ? (
        <FormAlert ref={alertRef} title={formError.title}>
          {formError.body}
        </FormAlert>
      ) : null}
      {notice}
      <p className="-mb-2 text-sm text-ap-muted">Todos los campos son obligatorios.</p>

      <StoreSection storeErrors={storeErrors} />

      <DocumentsSection
        legalType={legalType}
        onLegalTypeChange={(next) => {
          setLegalType(next)
          setDocumentErrors({})
        }}
        legalTypeError={legalTypeError}
        required={required}
        documentErrors={documentErrors}
        onDocumentErrors={setDocumentErrors}
      />

      {withAccount ? (
        <Section title="Tus datos de acceso" description="Con este correo y esta contraseña entrarás a Autopartco. Te pediremos verificar el correo.">
          <AccountFields prefix={ACCOUNT_PREFIX} errors={accountErrors} emailLabel="Tu correo personal" />
        </Section>
      ) : null}

      <Section title="Plan">
        {/* TODO(flujo): planes y pago (Wompi) después de la aprobación; aquí no se envía `planId`. */}
        <p className="rounded-md bg-ap-paper p-4 text-sm text-ap-ink">
          Elegirás tu plan después de la aprobación. Mientras tanto, tu almacén queda con la prueba gratuita.
        </p>
      </Section>

      <div className="flex flex-col gap-4 border-t border-ap-line pt-6">
        <Button type="submit" className="w-full sm:w-fit" loading={submitting} loadingText="Enviando solicitud…">
          Enviar solicitud
        </Button>
        {withAccount ? (
          <p className="text-sm text-ap-muted">
            ¿Solo buscas repuestos?{' '}
            <Link to="/registro/cliente" className={LINK_CLASS}>
              Crea una cuenta de cliente
            </Link>
          </p>
        ) : null}
        <SimulatedNotice />
      </div>
      <UnsavedChangesDialog blocker={blocker} />
    </form>
  )
}
