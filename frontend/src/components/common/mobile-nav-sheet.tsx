import { useState, type ReactNode } from 'react'
import { MenuIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

interface MobileNavSheetProps {
  /** Nombre accesible del botón y del panel, p. ej. «Menú del portal». */
  title: string
  description: string
  /** Logo y etiqueta del producto, arriba del panel (en escritorio ya están en la cabecera). */
  brand: ReactNode
  /** Menú del panel; recibe la función que lo cierra al navegar. */
  children: (close: () => void) => ReactNode
}

/**
 * Menú lateral móvil sobre grafito, común al portal y a `/admin`: botón de la cabecera (solo bajo `lg`) y panel
 * izquierdo con la marca arriba y el cierre a 44 px.
 */
export function MobileNavSheet({ title, description, brand, children }: MobileNavSheetProps) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            className="size-11 shrink-0 text-ap-white hover:bg-sidebar-accent hover:text-ap-white aria-expanded:bg-sidebar-accent aria-expanded:text-ap-white lg:hidden"
            aria-label={`Abrir ${title.toLowerCase()}`}
          />
        }
      >
        <MenuIcon className="size-5" aria-hidden />
      </SheetTrigger>
      <SheetContent side="left" showCloseButton={false} className="w-[min(16rem,85vw)] gap-0 border-ap-line-on-dark p-0 sm:max-w-64">
        <SheetHeader className="sr-only">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="ap-surface-dark flex h-full min-h-0 flex-col gap-5 pt-4">
          {brand}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">{children(() => setOpen(false))}</div>
        </div>
        <SheetClose
          aria-label="Cerrar menú"
          render={<Button variant="ghost" className="absolute top-2 right-2 size-11 text-ap-white hover:bg-sidebar-accent hover:text-ap-white" />}
        >
          <XIcon aria-hidden />
        </SheetClose>
      </SheetContent>
    </Sheet>
  )
}
