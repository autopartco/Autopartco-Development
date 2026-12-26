/**
 * Pista de que este navegador tuvo una sesión (ADR 0014 §2.4). No es una credencial: solo evita esperar
 * al servicio de cuentas para pedir el catálogo de un visitante. La autorización la decide siempre el servidor.
 */
const KEY = 'ap:session-hint'

/** Sin localStorage no se puede saber: devuelve `true` para conservar el comportamiento previo (esperar a la sesión). */
export function hasSessionHint(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return true
  }
}

export function setSessionHint(): void {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    // Sin almacenamiento: la pista no se guarda y la app sigue igual.
  }
}

export function clearSessionHint(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Ídem.
  }
}
