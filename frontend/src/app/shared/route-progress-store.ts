import { useEffect } from 'react'

/** Páginas diferidas que se están descargando (cada `PageFallback` montado cuenta una). */
let loadingPages = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

/** Se llama desde el fallback de `Suspense`: mientras está montado, la barra sabe que hay una carga. */
export function useReportPageLoading() {
  useEffect(() => {
    loadingPages += 1
    emit()
    return () => {
      loadingPages -= 1
      emit()
    }
  }, [])
}

/** Igual que `useReportPageLoading`, pero solo mientras `active` es verdadero (p. ej. una búsqueda en curso). */
export function useReportBusy(active: boolean) {
  useEffect(() => {
    if (!active) return
    loadingPages += 1
    emit()
    return () => {
      loadingPages -= 1
      emit()
    }
  }, [active])
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Retardo mínimo antes de mostrar la barra: casi inmediato, para que el clic tenga respuesta visible. */

/** Hay al menos una página diferida descargándose. */
export const isPageLoading = () => loadingPages > 0
