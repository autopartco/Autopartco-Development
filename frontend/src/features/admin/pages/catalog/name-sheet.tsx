import { useState } from 'react'
import { TextField } from '@/components/common/form-fields'
import { FormSheet } from '../../components/admin-kit'

/** Panel de un solo campo para crear o renombrar una categoría o un fabricante. */
export function NameSheet({
  title,
  description,
  label,
  hint,
  initial,
  submitLabel,
  what,
  validate,
  normalize = (value) => value.trim(),
  onSave,
  onClose,
}: {
  title: string
  description: string
  label: string
  hint?: string
  initial: string
  submitLabel: string
  what: string
  validate: (value: string) => string | undefined
  normalize?: (value: string) => string
  onSave: (value: string) => Promise<void>
  onClose: () => void
}) {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string>()
  return (
    <FormSheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={title}
      description={description}
      submitLabel={submitLabel}
      what={what}
      onSubmit={async () => {
        const clean = normalize(value)
        const problem = validate(clean)
        setError(problem)
        if (problem) {
          document.getElementById('catalogo-nombre')?.focus()
          return false
        }
        await onSave(clean)
      }}
    >
      <TextField id="catalogo-nombre" label={label} hint={hint} error={error} value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" required maxLength={100} autoFocus />
    </FormSheet>
  )
}
