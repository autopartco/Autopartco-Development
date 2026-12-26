import type { components } from '@/lib/api-schema'
import type { NoNull } from './util'

type Schemas = components['schemas']

/** `BranchLocationResponse`. `approximate`: el punto salió de la dirección y no se ajustó en el mapa. */
export type BranchLocation = Schemas['BranchLocationResponse']

/** `BranchResponse`. `openingHours`: horario semanal `{mon: [["08:00","18:00"]], …, notes}`; nulo o vacío = sin horario publicado. */
export type Branch = Schemas['BranchResponse']

/**
 * `BranchCreateRequest` / `BranchUpdateRequest` (en la edición, los campos son opcionales). `latitude`/`longitude`
 * son obligatorias al crear; al editar, si faltan y la dirección no cambió, el servidor conserva las anteriores.
 * `openingHours` (solo existe en la petición de edición): al editar, `{}` limpia el horario y omitido lo conserva.
 */
export type BranchInput = Omit<Schemas['BranchCreateRequest'], 'location'> & {
  location: NoNull<Schemas['BranchLocationRequest']>
  openingHours?: NonNullable<Schemas['BranchUpdateRequest']['openingHours']>
}
