/**
 * Sucursal activa del portal, recordada por persona y almacén en `localStorage`. Solo es una preferencia de
 * vista: el servidor vuelve a validar que la sucursal pertenezca al almacén en cada consulta. Si el navegador
 * bloquea el almacenamiento (modo privado, cuota), se trabaja sin recordar la elección.
 */
const PREFIX = 'autopartco:portal:sucursal'

const storageKey = (userKey: string, storeId: string) => `${PREFIX}:${userKey}:${storeId}`

export function readActiveBranch(userKey: string | undefined, storeId: string): string | undefined {
  if (!userKey) return undefined
  try {
    return window.localStorage.getItem(storageKey(userKey, storeId)) ?? undefined
  } catch {
    return undefined
  }
}

export function writeActiveBranch(userKey: string | undefined, storeId: string, branchId: string | undefined): void {
  if (!userKey) return
  try {
    if (branchId) window.localStorage.setItem(storageKey(userKey, storeId), branchId)
    else window.localStorage.removeItem(storageKey(userKey, storeId))
  } catch {
    // Sin almacenamiento disponible: la elección vale solo para esta visita.
  }
}

/**
 * `true` si alguna persona de este navegador recordó una sucursal para el almacén. Antes de conocer el perfil sirve
 * para no adelantar consultas que dependen de la sucursal activa: sin preferencia guardada se trabaja con todas.
 */
export function hasStoredBranchPreference(storeId: string): boolean {
  try {
    const suffix = `:${storeId}`
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (key?.startsWith(`${PREFIX}:`) && key.endsWith(suffix)) return true
    }
    return false
  } catch {
    return true
  }
}
