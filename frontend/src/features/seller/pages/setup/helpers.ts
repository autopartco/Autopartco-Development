import { ApiError } from '@/lib/api'
import { DOCUMENT_MAX_BYTES } from '../../api/types'

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp'
export const STEPS = ['Marca', 'Descripción', 'Revisar y activar'] as const
export const LAST_STEP = STEPS.length - 1
export const SHELL = 'mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-10'

/** Mensaje para el usuario según el código de error del backend al configurar el almacén. */
export function setupErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SELLER_EMAIL_NOT_VERIFIED') return 'Verifica tu correo antes de terminar la configuración del almacén.'
    if (error.code === 'SELLER_SETUP_NOT_PENDING') return 'Esta solicitud ya no está pendiente de configuración. Revisa su estado en tu portal.'
    if (error.code === 'SELLER_APPLICATION_NOT_FOUND') return 'No encontramos tu solicitud. Vuelve a iniciar sesión e inténtalo de nuevo.'
    return error.message
  }
  return 'No pudimos guardar la configuración. Inténtalo de nuevo.'
}

/** Imagen válida (tipo y tamaño) o mensaje de error. */
export function imageError(file: File | undefined): string | undefined {
  if (!file) return undefined
  if (!file.type.startsWith('image/')) return 'Sube una imagen PNG, JPG o WebP.'
  if (file.size > DOCUMENT_MAX_BYTES) return 'La imagen supera 10 MB.'
  return undefined
}
