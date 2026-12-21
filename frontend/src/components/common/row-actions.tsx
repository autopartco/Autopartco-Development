import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { MoreHorizontalIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export interface RowAction {
  label: string
  icon?: ReactNode
  /** Acción en pantalla (abre un diálogo, llama a la API). Excluyente con `href`. */
  onSelect?: () => void
  /** Destino interno: se renderiza como enlace. */
  href?: string
  /** Va al final, separada y en rojo semántico. Cada una pide confirmación en la pantalla que la usa. */
  destructive?: boolean
  disabled?: boolean
}

interface RowActionsProps {
  /** Nombre accesible del grupo, p. ej. «Acciones de Filtro de aceite». */
  label: string
  /** Se ignoran `false`, `null` y `undefined` para poder escribir condiciones en línea. */
  actions: (RowAction | false | null | undefined)[]
  className?: string
}

/**
 * Acciones por fila o tarjeta (§22.3): con 1–2 acciones, botones visibles; desde 3, menú «⋯» con la
 * destructiva al final tras un separador. Sin acciones no pinta nada.
 */
export function RowActions({ label, actions, className }: RowActionsProps) {
  const present = actions.filter((action): action is RowAction => Boolean(action))
  if (present.length === 0) return null
  // La destructiva siempre al final, sea cual sea el orden en que llegó.
  const safe = present.filter((action) => !action.destructive)
  const destructive = present.filter((action) => action.destructive)
  const ordered = [...safe, ...destructive]

  if (ordered.length <= 2) {
    return (
      <div role="group" aria-label={label} className={cn('inline-flex items-center gap-1.5', className)}>
        {ordered.map((action) => {
          const variant = action.destructive ? 'outline' : 'ghost'
          const tone = action.destructive ? 'text-ap-danger hover:text-ap-danger' : undefined
          const content = (
            <>
              {action.icon}
              {action.label}
            </>
          )
          return action.href !== undefined && !action.disabled ? (
            <Link key={action.label} to={action.href} className={cn(buttonVariants({ variant, size: 'sm' }), 'pointer-coarse:h-11', tone)}>
              {content}
            </Link>
          ) : (
            <Button key={action.label} type="button" variant={variant} size="sm" disabled={action.disabled} onClick={action.onSelect} className={cn('pointer-coarse:h-11', tone)}>
              {content}
            </Button>
          )
        })}
      </div>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className={cn(
          'inline-flex size-10 items-center justify-center rounded-md text-ap-graphite outline-none ap-transition-colors hover:bg-ap-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ap-red data-popup-open:bg-ap-paper pointer-coarse:size-11',
          className,
        )}
      >
        <MoreHorizontalIcon className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {safe.map((action) => (
          <RowActionItem key={action.label} action={action} />
        ))}
        {safe.length > 0 && destructive.length > 0 ? <DropdownMenuSeparator /> : null}
        {destructive.map((action) => (
          <RowActionItem key={action.label} action={action} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function RowActionItem({ action }: { action: RowAction }) {
  const variant = action.destructive ? 'destructive' : 'default'
  const content = (
    <>
      {action.icon}
      {action.label}
    </>
  )
  return action.href !== undefined ? (
    <DropdownMenuItem variant={variant} disabled={action.disabled} render={<Link to={action.href} />}>
      {content}
    </DropdownMenuItem>
  ) : (
    <DropdownMenuItem variant={variant} disabled={action.disabled} onClick={action.onSelect}>
      {content}
    </DropdownMenuItem>
  )
}
