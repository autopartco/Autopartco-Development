export const MAX_PRODUCTS = 20
export const MAX_DAYS = 90
export const MAX_START_AHEAD_DAYS = 60

export interface PickItem {
  id: string
  label: string
  detail?: string
}

export const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((value) => value !== id) : [...list, id])
