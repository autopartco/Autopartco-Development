export interface BranchLocation {
  id?: string
  addressLine: string
  addressComplement: string | null
  city: string
  department: string
  country: string | null
  postalCode: string | null
  latitude: number | null
  longitude: number | null
  /** El punto salió de la dirección y no se ajustó en el mapa. */
  approximate?: boolean
}

/** `BranchResponse`. */
export interface Branch {
  id: string
  storeId: string
  name: string
  numberPhone: string
  state: string
  location: BranchLocation | null
  /** Horario semanal `{mon: [["08:00","18:00"]], …, notes}`; ausente o vacío = sin horario publicado. */
  openingHours?: Record<string, unknown> | null
}

/** `BranchCreateRequest` / `BranchUpdateRequest` (en la edición, los campos son opcionales). */
export interface BranchInput {
  name: string
  numberPhone: string
  location: {
    addressLine: string
    addressComplement?: string
    city: string
    department: string
    country?: string
    postalCode?: string
    /** Obligatorias al crear; al editar, si faltan y la dirección no cambió, el servidor conserva las anteriores. */
    latitude?: number
    longitude?: number
    approximate?: boolean
  }
  /** Al crear, omitido = sin horario. Al editar, `{}` borra el horario y omitido lo conserva. */
  openingHours?: Record<string, unknown>
}
