import type { ReactNode } from 'react'
import { Breadcrumbs, type Crumb } from '@/components/common/page-header'
import { helpLabel, warnLongDescription } from '@/components/common/page-header-utils'
import { HelpHint } from '@/components/common/help-hint'
import { cn } from '@/lib/utils'

interface PageHeaderProps {
  title: ReactNode
  /** ≤ 120 caracteres; la ayuda larga va en `help` (§21 regla 8). */
  description?: ReactNode
  /** Ayuda larga bajo demanda, en un popover junto al título. */
  help?: ReactNode
  /** Acción principal (una por región) y secundarias, alineadas a la derecha desde `sm`. */
  actions?: ReactNode
  crumbs?: Crumb[]
  /** Índice de sección sobre el título (`ap-index`): contexto real, no decoración. */
  label?: ReactNode
  /** Contenido bajo el título (insignias, metadatos). */
  meta?: ReactNode
  className?: string
}

/**
 * Encabezado de cada pantalla del portal (§5.2, §7.3): migas opcionales, `h1` de herramienta
 * (28–32px, 600), descripción breve y la acción principal a la derecha. Deja espacio a los datos.
 */
export function PageHeader({ title, description, help, actions, crumbs, label, meta, className }: PageHeaderProps) {
  warnLongDescription(description, title)
  return (
    <header className={cn('mb-6 flex flex-col gap-3', className)}>
      {crumbs ? <Breadcrumbs items={crumbs} /> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          {label ? <p className="ap-index">{label}</p> : null}
          <div className="flex items-center gap-2">
            <h1 className="text-page-title text-ap-ink">{title}</h1>
            {help ? <HelpHint label={helpLabel(title)}>{help}</HelpHint> : null}
          </div>
          {description ? <div className="max-w-2xl text-ap-muted">{description}</div> : null}
          {meta ? <div className="mt-1 flex flex-wrap items-center gap-2">{meta}</div> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  )
}
