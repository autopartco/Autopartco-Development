import { CircleAlertIcon } from 'lucide-react'
import { UnsavedChangesDialog } from '@/components/common/unsaved-changes-dialog'
import { Button } from '@/components/ui/button'
import { useUnsavedChanges } from '@/lib/use-unsaved-changes'

export interface SaveBarProps {
  /** Hay cambios sin guardar: solo entonces se muestra la barra. */
  dirty: boolean
  /** Guardado en curso: el botón primario muestra la carga y «Descartar» se bloquea. */
  saving: boolean
  onSave(): void
  /** Restaura los valores guardados (p. ej. `draft.reset()`). */
  onDiscard(): void
  /** Mensaje del último intento de guardado fallido; se anuncia con `role="alert"`. */
  error?: string
}

/**
 * Barra de guardado de los formularios de ajustes (§7.5): fija abajo dentro del `main`, aparece solo con
 * cambios sin guardar y reemplaza el botón «Guardar» deshabilitado al final de la página.
 * También protege la salida: mientras haya cambios, bloquea la navegación y el cierre de la pestaña
 * (`useUnsavedChanges`) y pregunta con `UnsavedChangesDialog`. La página no debe añadir otra guardia.
 */
export function SaveBar({ dirty, saving, onSave, onDiscard, error }: SaveBarProps) {
  const blocker = useUnsavedChanges(dirty && !saving)
  return (
    <>
      {dirty ? (
        <div
          role="region"
          aria-label="Cambios sin guardar"
          className="sticky bottom-0 z-20 -mx-4 -mb-6 mt-2 border-t border-ap-line bg-ap-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
        >
          <div className="flex flex-wrap items-center gap-3">
            <p className="mr-auto text-sm text-ap-muted">Tienes cambios sin guardar.</p>
            <Button type="button" variant="ghost" className="h-11 px-4" disabled={saving} onClick={onDiscard}>
              Descartar
            </Button>
            <Button type="button" className="h-11 px-6" loading={saving} loadingText="Guardando…" onClick={onSave}>
              Guardar cambios
            </Button>
          </div>
          <div aria-live="assertive" role="alert">
            {error ? (
              <p className="mt-2 flex items-start gap-1.5 text-sm font-medium text-ap-danger">
                <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      <UnsavedChangesDialog blocker={blocker} />
    </>
  )
}
