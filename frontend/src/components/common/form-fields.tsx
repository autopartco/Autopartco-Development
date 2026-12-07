import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { CircleAlertIcon, EyeIcon, EyeOffIcon } from 'lucide-react'
import { HelpHint } from '@/components/common/help-hint'
import { cn } from '@/lib/utils'

/**
 * Campos de formulario accesibles: etiqueta visible, ayuda y error enlazados con
 * `aria-describedby`, `aria-invalid` y tamaño táctil de 44px.
 */

export const INPUT_CLASS =
  'h-11 w-full min-w-0 rounded-md border border-input bg-ap-white px-3 text-base text-ap-ink placeholder:text-ap-muted transition-colors hover:border-ap-graphite focus-visible:border-ap-graphite disabled:cursor-not-allowed disabled:bg-ap-paper disabled:opacity-60 aria-[invalid=true]:border-ap-danger sm:text-sm'

interface FieldShellProps {
  id: string
  label: ReactNode
  hint?: ReactNode
  /** Ayuda larga (> 60 caracteres, §7.5/§21): se abre bajo demanda en un «?» junto a la etiqueta. */
  helpHint?: ReactNode
  error?: string
  optional?: boolean
  className?: string
  children: (describedBy: string | undefined) => ReactNode
}

export function FieldShell({ id, label, hint, helpHint, error, optional, className, children }: FieldShellProps) {
  const hintId = hint ? `${id}-ayuda` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined
  const labelNode = (
    <label htmlFor={id} className="text-sm font-semibold text-ap-ink">
      {label}
      {optional ? <span className="ml-1 font-normal text-ap-muted">(opcional)</span> : null}
    </label>
  )
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      {helpHint ? (
        <div className="flex items-center gap-1">
          {labelNode}
          <HelpHint label={typeof label === 'string' ? `Ayuda: ${label}` : 'Ayuda del campo'}>{helpHint}</HelpHint>
        </div>
      ) : (
        labelNode
      )}
      {children(describedBy)}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-ap-danger">
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-xs text-ap-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  id: string
  label: ReactNode
  hint?: ReactNode
  /** Ayuda larga en un «?» junto a la etiqueta (ver `FieldShell`). */
  helpHint?: ReactNode
  error?: string
  optional?: boolean
  containerClassName?: string
}

export const TextField = forwardRef<HTMLInputElement, InputProps>(function TextField(
  { id, label, hint, helpHint, error, optional, containerClassName, className, ...props },
  ref,
) {
  return (
    <FieldShell id={id} label={label} hint={hint} helpHint={helpHint} error={error} optional={optional} className={containerClassName}>
      {(describedBy) => (
        <input
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(INPUT_CLASS, className)}
          {...props}
        />
      )}
    </FieldShell>
  )
})

/** Contraseña con botón para mostrarla u ocultarla (el botón anuncia su estado con `aria-pressed`). */
export function PasswordField({ id, label, hint, helpHint, error, containerClassName, className, ...props }: InputProps) {
  const [visible, setVisible] = useState(false)
  return (
    <FieldShell id={id} label={label} hint={hint} helpHint={helpHint} error={error} className={containerClassName}>
      {(describedBy) => (
        <div className="relative">
          <input
            id={id}
            type={visible ? 'text' : 'password'}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            autoCapitalize="none"
            spellCheck={false}
            className={cn(INPUT_CLASS, 'pr-12', className)}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((value) => !value)}
            aria-pressed={visible}
            aria-controls={id}
            aria-label="Mostrar contraseña"
            className="absolute top-0 right-0 grid size-11 place-items-center rounded-md text-ap-muted hover:text-ap-ink focus-visible:-outline-offset-2!"
          >
            {visible ? <EyeOffIcon className="size-5" aria-hidden /> : <EyeIcon className="size-5" aria-hidden />}
          </button>
        </div>
      )}
    </FieldShell>
  )
}

/**
 * Mensaje de error o éxito de todo el formulario. Recibe el foco al aparecer
 * (`tabIndex={-1}`) para que lectores de pantalla y teclado lo encuentren.
 */
const FORM_ALERT_TONE = {
  error: { box: 'border-ap-danger/30 bg-ap-danger-soft', title: 'text-ap-danger' },
  success: { box: 'border-ap-success/30 bg-ap-success-soft', title: 'text-ap-success' },
  info: { box: 'border-ap-line bg-ap-paper', title: 'text-ap-ink' },
} as const

export const FormAlert = forwardRef<HTMLDivElement, { tone?: 'error' | 'info' | 'success'; title: string; children?: ReactNode }>(
  function FormAlert({ tone = 'error', title, children }, ref) {
    const styles = FORM_ALERT_TONE[tone]
    return (
      <div
        ref={ref}
        tabIndex={-1}
        role={tone === 'error' ? 'alert' : 'status'}
        className={cn('flex flex-col gap-1 rounded-xl border p-4 text-sm outline-none', styles.box)}
      >
        <p className={cn('font-semibold', styles.title)}>{title}</p>
        {children ? <div className="text-ap-ink">{children}</div> : null}
      </div>
    )
  },
)
