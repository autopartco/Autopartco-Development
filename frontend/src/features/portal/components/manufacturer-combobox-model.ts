import type { StoreManufacturer } from '../api/types'

/** Fabricante elegido: uno existente (`id`) o uno nuevo local (`newName`) que viaja con el producto. */
export interface ManufacturerChoice {
  id: string
  newName: string
  /** El usuario confirmó que el nombre nuevo no es ninguno de los parecidos. */
  confirmed: boolean
}

export interface Opt {
  value: string
  text: string
  approved: boolean
  isNew?: boolean
  /** Fila «Agregar “texto”»: no es un fabricante, dispara la comprobación de parecidos. */
  create?: boolean
}

export interface Similar {
  name: string
  suggestions: { id: string; name: string }[]
}

export const NEW_PREFIX = 'new:'
export const CREATE_PREFIX = 'create:'
export const SIMILAR_FROM = 0.6
export const MAX_OPTIONS = 50
export const LOAD_DELAY_MS = 250
export const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const cleanName = (value: string) => value.trim().replace(/\s+/g, ' ')
export const toOpt = (item: StoreManufacturer): Opt => ({ value: item.id, text: item.name, approved: item.approved })
export const newOpt = (name: string): Opt => ({ value: NEW_PREFIX + name, text: name, approved: false, isNew: true })
export const choiceKey = (choice: ManufacturerChoice) => choice.id || (choice.newName ? NEW_PREFIX + choice.newName : '')

/** Coincidencia sin acentos ni mayúsculas; lo que devuelve el servidor (errores ortográficos) también cuenta. */
export function score(item: Opt, query: string, remote: Set<string> | undefined): number {
  if (!query) return 1
  const text = normalize(item.text)
  if (text === query) return 4
  if (text.startsWith(query)) return 3
  const tokens = query.split(' ').filter(Boolean)
  if (tokens.length > 0 && tokens.every((token) => text.includes(token))) return 2
  return remote?.has(item.value) ? 1 : 0
}
