import { Link } from 'react-router'
import { cn } from '@/lib/utils'

interface SectionHeaderProps {
  /** ≤ 6 palabras. */
  title: string
  /** `ap-index`: solo si aporta un dato real. */
  index?: string
  /** ≤ 90 caracteres, una línea. */
  description?: string
  /** Enlace secundario alineado a la derecha desde `sm`. */
  action?: { label: string; to: string }
  as?: 'h2' | 'h3'
  className?: string
}

const MAX_DESCRIPTION = 90
const MAX_TITLE_WORDS = 6

/** Encabezado de sección con límites de contenido (§21): avisa en desarrollo si se exceden. */
export function SectionHeader({ title, index, description, action, as: Tag = 'h2', className }: SectionHeaderProps) {
  if (import.meta.env.DEV) {
    if (description && description.length > MAX_DESCRIPTION) {
      console.warn(`SectionHeader «${title}»: description supera ${MAX_DESCRIPTION} caracteres (${description.length}).`)
    }
    const words = title.trim().split(/\s+/).filter(Boolean).length
    if (words > MAX_TITLE_WORDS) {
      console.warn(`SectionHeader «${title}»: title supera ${MAX_TITLE_WORDS} palabras (${words}).`)
    }
  }

  return (
    <div className={cn('mb-6 flex flex-col gap-3 sm:mb-8 sm:flex-row sm:items-end sm:justify-between sm:gap-10', className)}>
      <div className="flex min-w-0 flex-col gap-2">
        {index ? <p className="ap-index">{index}</p> : null}
        <Tag className="text-section text-ap-ink">{title}</Tag>
        {description ? <p className="text-ap-muted">{description}</p> : null}
      </div>
      {action ? (
        <Link
          to={action.to}
          className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline"
        >
          {action.label}
        </Link>
      ) : null}
    </div>
  )
}
