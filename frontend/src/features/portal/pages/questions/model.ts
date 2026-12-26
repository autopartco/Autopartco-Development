export const ANSWER_MAX = 1000

export type Status = 'sin-responder' | 'respondidas' | 'todas'

export const STATUS_FILTERS: { value: Status; label: string }[] = [
  { value: 'sin-responder', label: 'Sin responder' },
  { value: 'respondidas', label: 'Respondidas' },
  { value: 'todas', label: 'Todas' },
]
