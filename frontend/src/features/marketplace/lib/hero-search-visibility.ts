import { useSyncExternalStore } from 'react'

/**
 * Estado compartido entre el buscador del hero (inicio) y el de la cabecera: la cabecera lo oculta mientras el del
 * hero sigue a la vista. Por defecto el del hero se da por visible, para que la cabecera no parpadee al cargar.
 */
let visible = true
const listeners = new Set<() => void>()

export function setHeroSearchVisible(next: boolean): void {
  if (visible === next) return
  visible = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useHeroSearchVisible(): boolean {
  return useSyncExternalStore(subscribe, () => visible, () => true)
}
