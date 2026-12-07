import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface FormSectionProps {
  /** Título de la sección; es un encabezado `h2` que nombra la región. */
  title: ReactNode
  description?: ReactNode
  /** Elemento a la derecha del título (estado, contador, ayuda). */
  aside?: ReactNode
  /** Deshabilita todos los controles de la sección (p. ej. mientras se envía). */
  disabled?: boolean
  className?: string
  children: ReactNode
  /** `id` del contenedor, útil para enfocar la sección desde un resumen de errores. */
  id?: string
  /**
   * `stacked` (por defecto): título encima de los campos. `split`: en `lg`, título y descripción a la
   * izquierda (18rem) y campos a la derecha; en móvil se apila. Las etiquetas siguen encima del campo (§7.5).
   */
  layout?: 'stacked' | 'split'
}

/**
 * Sección de un formulario (§8.2/§8.3): sección abierta, sin tarjeta ni borde propio; no
 * envolverla en `Card` ni anidar tarjetas dentro. Agrupa campos relacionados con un título
 * y una ayuda. Usa `fieldset`
 * para que `disabled` bloquee los controles y los lectores de pantalla anuncien el grupo; el
 * título (`h2`) es el nombre accesible.
 */
export function FormSection({ title, description, aside, disabled, className, children, id, layout = 'stacked' }: FormSectionProps) {
  const split = layout === 'split'
  const autoId = useId()
  const sectionId = id ?? autoId
  const titleId = `${sectionId}-titulo`
  const descriptionId = description ? `${sectionId}-descripcion` : undefined
  return (
    <fieldset
      id={sectionId}
      tabIndex={-1}
      disabled={disabled}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={cn(
        'min-w-0 outline-none',
        split ? 'grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-x-10' : 'flex flex-col gap-4',
        className,
      )}
    >
      <div className={cn('flex flex-wrap items-start justify-between gap-2', split && 'lg:flex-col lg:justify-start')}>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={titleId} tabIndex={-1} className="text-block-title text-ap-ink outline-offset-4 focus-visible:rounded-sm">
            {title}
          </h2>
          {description ? (
            <p id={descriptionId} className="max-w-prose text-sm text-ap-muted">
              {description}
            </p>
          ) : null}
        </div>
        {aside}
      </div>
      {split ? <div className="flex min-w-0 max-w-3xl flex-col gap-4">{children}</div> : children}
    </fieldset>
  )
}
