import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'

export interface Figure {
  label: string
  value: ReactNode
  /** Contexto o advertencia breve. */
  hint?: ReactNode
  /** Cifra que pide revisión: texto ámbar además de la línea (no solo color). */
  attention?: boolean
  /** Destino para revisar el detalle (la cifra entera es el enlace). */
  to?: string
}

/**
 * Cifras de contexto de un bloque, en una línea de definición (no tarjetas KPI, §7.4/§20.14): valores con
 * cifras tabulares separados por divisores finos. Acompañan a un gráfico o una tabla, no la sustituyen.
 */
export function FigureList({ items, className }: { items: Figure[]; className?: string }) {
  return (
    <dl className={cn('flex flex-wrap gap-y-3 divide-x divide-ap-line', className)}>
      {items.map((item) => {
        const body = (
          <>
            <dt className="text-sm text-ap-muted">{item.label}</dt>
            <dd className={cn('ap-price text-lg leading-tight', item.attention ? 'text-ap-warning' : 'text-ap-ink')}>{item.value}</dd>
            {item.hint ? <dd className={cn('text-xs', item.attention ? 'font-medium text-ap-warning' : 'text-ap-muted')}>{item.hint}</dd> : null}
          </>
        )
        return (
          <div key={item.label} className="flex min-w-0 flex-col gap-0.5 px-4 first:pl-0">
            {item.to ? (
              <Link to={item.to} className="-mx-1 flex flex-col gap-0.5 rounded-sm px-1 underline-offset-4 hover:bg-ap-paper hover:underline">
                {body}
              </Link>
            ) : (
              body
            )}
          </div>
        )
      })}
    </dl>
  )
}
