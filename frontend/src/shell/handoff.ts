import { useLayoutEffect } from 'react'

/*
 * Traspaso de la carcasa del build a la app (ADR 0014 §2.3). `index.html` y `dist/_shell/*.html` traen
 * `<div id="app-shell" data-shell="…">` delante de `<div id="root">`, y mientras exista la carcasa el CSS oculta `#root`
 * (`#app-shell ~ #root`). Retirarla la sustituye por la app ya montada, y con ella desaparecen los ids duplicados
 * (`contenido`, `hero-title`, `buscar-tienda`, `categorias-servicio-titulo`).
 */

const SHELL_ID = 'app-shell'

/** Plazo máximo de la carcasa si la página no llega a traspasar (`armShellSafety`, desde `main.tsx`). */
export const SHELL_SAFETY_MS = 10_000

/** Nombre de la carcasa presente (`data-shell`), o `undefined` si la página no trae ninguna. */
export function currentShell(): string | undefined {
  return document.getElementById(SHELL_ID)?.dataset.shell
}

/** Retira la carcasa y deja visible la app. Idempotente: sin carcasa no hace nada. */
export function retireShell(): void {
  const shell = document.getElementById(SHELL_ID)
  if (!shell) return
  // Si el foco estaba dentro de la carcasa, al retirarla se perdería: pasa al contenido de la app.
  const hadFocus = shell.contains(document.activeElement) && document.activeElement !== document.body
  shell.remove()
  if (hadFocus) document.getElementById('contenido')?.focus({ preventScroll: true })
}

/**
 * Red de seguridad al arranque: si la carcasa sigue a los 10 s (la app no llegó a montar su layout), se retira para
 * que no tape la página de error. Sin carcasa no programa nada.
 */
export function armShellSafety(): void {
  if (!document.getElementById(SHELL_ID)) return
  window.setTimeout(retireShell, SHELL_SAFETY_MS)
}

/** Retira la carcasa en un layout effect (antes de pintar) cuando la página ya tiene qué mostrar. */
export function useShellHandoff(ready: boolean): void {
  useLayoutEffect(() => {
    if (ready) retireShell()
  }, [ready])
}
