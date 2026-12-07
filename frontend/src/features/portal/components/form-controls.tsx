import { forwardRef, type FocusEvent, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { FieldShell, INPUT_CLASS } from '@/components/common/form-fields'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  id: string
  label: ReactNode
  hint?: ReactNode
  /** Ayuda larga en un «?» junto a la etiqueta (ver `FieldShell`). */
  helpHint?: ReactNode
  error?: string
  optional?: boolean
  containerClassName?: string
}

/** Área de texto con etiqueta visible, ayuda y error enlazados (`aria-describedby`, `aria-invalid`). */
export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextAreaField(
  { id, label, hint, helpHint, error, optional, containerClassName, className, ...props },
  ref,
) {
  return (
    <FieldShell id={id} label={label} hint={hint} helpHint={helpHint} error={error} optional={optional} className={containerClassName}>
      {(describedBy) => (
        <textarea
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(INPUT_CLASS, 'h-auto min-h-24 py-2.5 leading-normal', className)}
          {...props}
        />
      )}
    </FieldShell>
  )
})

/** Evento que recibe `onChange` de `SelectField`: compatible con el uso habitual `event.target.value`. */
export interface SelectFieldChangeEvent {
  target: { value: string; name: string; id: string }
  currentTarget: { value: string; name: string; id: string }
}

type SelectProps = {
  id: string
  label: ReactNode
  hint?: ReactNode
  /** Ayuda larga en un «?» junto a la etiqueta (ver `FieldShell`). */
  helpHint?: ReactNode
  error?: string
  optional?: boolean
  containerClassName?: string
  /** Clase del disparador (el campo visible). */
  className?: string
  /** Texto de la opción vacía (valor `''`); sin él no hay opción vacía. */
  placeholder?: string
  options: { value: string; label: string; disabled?: boolean }[]
  value?: string
  defaultValue?: string
  onChange?: (event: SelectFieldChangeEvent) => void
  onBlur?: (event: FocusEvent<HTMLButtonElement>) => void
  disabled?: boolean
  required?: boolean
  /** Nombre en el formulario: Base UI mantiene un `<input type="hidden">` para `FormData` y `required`. */
  name?: string
  autoFocus?: boolean
}

type Item = { value: string | null; label: string; disabled?: boolean }

const toInner = (raw: string | undefined) => (raw === undefined ? undefined : raw === '' ? null : raw)

/**
 * Lista desplegable del sistema (Base UI Select) con la misma anatomía que `TextField`:
 * etiqueta asociada por `id` al disparador, `aria-invalid`, `aria-describedby`, foco visible y teclado
 * (flechas, Inicio/Fin, búsqueda por letras, Enter/Espacio, Escape).
 *
 * Compatibilidad: la API pública no cambia. `onChange` recibe un evento sintético
 * `{ target: { value, name, id } }`, así que las llamadas existentes (`event.target.value`) siguen igual;
 * la opción vacía sigue valiendo `''` (internamente `null`, para que se vea como placeholder).
 * `ref` apunta al disparador (`HTMLButtonElement`), que es lo que se enfoca (`ref.current.focus()` y
 * `focusFirstError` por `id`). Con `name`/`required`, Base UI mantiene un input oculto, así que el envío
 * con `FormData` y la validación nativa se conservan.
 * El popup se abre debajo, con el ancho del campo y alto máximo con scroll (listas largas, 375 px).
 */
export const SelectField = forwardRef<HTMLButtonElement, SelectProps>(function SelectField(
  {
    id,
    label,
    hint,
    helpHint,
    error,
    optional,
    containerClassName,
    className,
    placeholder,
    options,
    value,
    defaultValue,
    onChange,
    onBlur,
    disabled,
    required,
    name,
    autoFocus,
  },
  ref,
) {
  const items: Item[] = placeholder !== undefined ? [{ value: null, label: placeholder }, ...options] : options

  return (
    <FieldShell id={id} label={label} hint={hint} helpHint={helpHint} error={error} optional={optional} className={containerClassName}>
      {(describedBy) => (
        <Select
          items={items}
          value={toInner(value)}
          defaultValue={toInner(defaultValue)}
          onValueChange={(next) => {
            const target = { value: typeof next === 'string' ? next : '', name: name ?? '', id }
            onChange?.({ target, currentTarget: target })
          }}
          disabled={disabled}
          required={required}
          name={name}
        >
          <SelectTrigger
            ref={ref}
            id={id}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            onBlur={onBlur}
            autoFocus={autoFocus}
            className={cn(INPUT_CLASS, 'flex items-center justify-between gap-2 pr-2.5 text-left whitespace-nowrap', className)}
          >
            <SelectValue placeholder={placeholder} className="min-w-0 truncate" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} align="start" className="max-h-[min(20rem,var(--available-height))]">
            {items.map((item) => (
              <SelectItem
                key={item.value ?? '__vacio'}
                value={item.value}
                disabled={item.disabled}
                className="*:first:shrink *:first:whitespace-normal"
              >
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FieldShell>
  )
})
