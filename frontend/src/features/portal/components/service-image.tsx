import { useId, useRef, useState, type ChangeEvent } from 'react'
import { ImageIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { actionErrorMessage } from '@/lib/errors'
import { getStoreServicesService, SERVICE_IMAGE_MAX_BYTES, SERVICE_IMAGE_TYPES, type StoreServiceItem } from '../api/store-services-service'
import { usePortal } from '../context'

/** Imagen del servicio: se guarda al elegir el archivo (no depende de «Guardar cambios»). */
export function ServiceImage({ service, onChanged }: { service: StoreServiceItem; onChanged: (service: StoreServiceItem) => void }) {
  const { storeId, invalidateStore } = usePortal()
  const inputId = useId()
  const hintId = `${inputId}-ayuda`
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [broken, setBroken] = useState<string | null>(null)

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!SERVICE_IMAGE_TYPES.includes(file.type)) return setError('Solo se permiten imágenes PNG, JPEG o WebP.')
    if (file.size > SERVICE_IMAGE_MAX_BYTES) return setError('La imagen no puede superar 5 MB.')
    setError(undefined)
    setPending(true)
    try {
      onChanged(await (await getStoreServicesService()).uploadImage(storeId, service.id, file))
      invalidateStore()
      toast.success('Guardamos la imagen del servicio.')
    } catch (cause) {
      setError(actionErrorMessage(cause, 'No pudimos subir la imagen. Inténtalo de nuevo.'))
    } finally {
      setPending(false)
    }
  }

  const shown = service.imageUrl && broken !== service.imageUrl ? service.imageUrl : undefined
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-ap-ink">Imagen</p>
      <div className="flex items-center gap-4">
        <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-ap-line bg-ap-paper text-ap-muted">
          {shown ? (
            <img src={shown} alt={`Imagen de ${service.name}`} className="size-full object-cover" onError={() => setBroken(service.imageUrl)} />
          ) : (
            <span className="flex flex-col items-center gap-1 px-2 text-center text-xs">
              <ImageIcon className="size-5" aria-hidden />
              Sin imagen
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={input} id={inputId} type="file" accept={SERVICE_IMAGE_TYPES.join(',')} className="sr-only" aria-describedby={hintId} onChange={(event) => void upload(event)} disabled={pending} />
          <Button type="button" variant="outline" className="h-11 px-4" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? 'Subiendo…' : service.imageUrl ? 'Cambiar imagen' : 'Subir imagen'}
          </Button>
          {service.imageUrl ? (
            <Button type="button" variant="ghost" className="h-11 px-3" disabled={pending} onClick={() => setConfirmRemove(true)}>
              Quitar
            </Button>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-medium text-ap-danger">
          {error}
        </p>
      ) : null}
      <p id={hintId} className="text-xs text-ap-muted">
        PNG, JPEG o WebP de hasta 5 MB. Se guarda al elegir el archivo.
      </p>
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="¿Quitar la imagen del servicio?"
        description="El servicio se mostrará con el ícono de su categoría."
        confirmLabel="Quitar imagen"
        destructive
        onConfirm={async () => {
          onChanged(await (await getStoreServicesService()).removeImage(storeId, service.id))
          invalidateStore()
          toast.success('Quitamos la imagen del servicio.')
        }}
      />
    </div>
  )
}