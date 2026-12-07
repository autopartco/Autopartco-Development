import type { ReactNode } from 'react'
import { CircleHelpIcon } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

interface HelpHintProps {
  /** Nombre accesible del botón (p. ej. «Ayuda: Inventario»). */
  label: string
  /** Texto de ayuda que se muestra en el popover. */
  children: ReactNode
}

/**
 * Ayuda contextual bajo demanda (§21 regla 8): botón «?» que abre un popover con el texto.
 * Se abre con clic, Enter o Espacio y se cierra con Escape.
 */
export function HelpHint({ label, children }: HelpHintProps) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        className="relative inline-grid size-6 shrink-0 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-[''] place-items-center rounded-full text-ap-muted transition-colors hover:text-ap-ink data-popup-open:text-ap-ink"
      >
        <CircleHelpIcon className="size-4" aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="max-w-80 text-ap-ink">{children}</PopoverContent>
    </Popover>
  )
}
