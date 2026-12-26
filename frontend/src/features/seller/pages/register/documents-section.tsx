import { FieldShell, INPUT_CLASS } from '@/components/common/form-fields'
import { cn } from '@/lib/utils'
import { DOCUMENT_ACCEPT, DOCUMENT_LABELS, DOCUMENT_MAX_BYTES, type LegalType, type SellerDocumentKey } from '../../api/types'
import { documentId, LEGAL_TYPES } from './constants'
import { megabytes } from './helpers'
import { Section } from './layout'

interface DocumentsSectionProps {
  legalType: LegalType
  onLegalTypeChange: (legalType: LegalType) => void
  legalTypeError: string | undefined
  required: readonly SellerDocumentKey[]
  documentErrors: Partial<Record<SellerDocumentKey, string>>
  onDocumentErrors: (update: (current: Partial<Record<SellerDocumentKey, string>>) => Partial<Record<SellerDocumentKey, string>>) => void
}

export function DocumentsSection({ legalType, onLegalTypeChange, legalTypeError, required, documentErrors, onDocumentErrors }: DocumentsSectionProps) {
  return (
      <Section
        title="Tipo de persona y documentos"
        description="PDF, PNG o JPG de hasta 10 MB cada uno. Los documentos los ve solo el equipo que revisa tu solicitud."
      >
        <div className="flex flex-col gap-5">
          <div role="radiogroup" aria-label="Tipo de persona" aria-describedby={legalTypeError ? 'tipo-error' : undefined} className="grid gap-2 sm:grid-cols-2">
            {LEGAL_TYPES.map((option) => (
              <label
                key={option.value}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-ap-line-strong bg-ap-white p-4 transition-colors hover:bg-ap-paper has-[:checked]:border-ap-red has-[:checked]:bg-ap-red-tint has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-(--focus)"
              >
                <input
                  id={`tipo-${option.value}`}
                  type="radio"
                  name="legalType"
                  value={option.value}
                  checked={legalType === option.value}
                  onChange={() => onLegalTypeChange(option.value)}
                  className="mt-1 size-4 shrink-0 accent-[var(--ap-red)]"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold text-ap-ink">{option.label}</span>
                  <span className="text-sm text-ap-muted">{option.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {legalTypeError ? (
            <p id="tipo-error" className="text-sm font-medium text-ap-danger">
              {legalTypeError}
            </p>
          ) : null}
          <div className="grid gap-5 sm:grid-cols-2">
            {required.map((key) => (
              <FieldShell key={`${legalType}-${key}`} id={documentId(key)} label={DOCUMENT_LABELS[key]} error={documentErrors[key]}>
                {(describedBy) => (
                  <input
                    id={documentId(key)}
                    name={documentId(key)}
                    type="file"
                    accept={DOCUMENT_ACCEPT}
                    required
                    // Validación local al elegir el archivo (tamaño); no se sube nada hasta «Enviar solicitud».
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      onDocumentErrors((current) => ({
                        ...current,
                        [key]: file && file.size > DOCUMENT_MAX_BYTES ? `El archivo pesa ${megabytes(file.size)}; el máximo es 10 MB.` : undefined,
                      }))
                    }}
                    aria-invalid={documentErrors[key] ? true : undefined}
                    aria-describedby={describedBy}
                    className={cn(
                      INPUT_CLASS,
                      'h-auto min-h-11 cursor-pointer py-1.5 file:mr-3 file:h-8 file:cursor-pointer file:rounded-md file:border-0 file:bg-ap-paper file:px-3 file:text-sm file:font-semibold file:text-ap-ink',
                    )}
                  />
                )}
              </FieldShell>
            ))}
          </div>
        </div>
      </Section>
  )
}
