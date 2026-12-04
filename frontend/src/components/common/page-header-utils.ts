import type { ReactNode } from 'react'

/** Aviso en desarrollo: descripciones largas deben ir en `help` (§21 regla 8). */
export function warnLongDescription(description: ReactNode, title: ReactNode) {
  if (import.meta.env.DEV && typeof description === 'string' && description.length > 120) {
    console.warn(`PageHeader «${typeof title === 'string' ? title : '?'}»: description supera 120 caracteres; usa help.`)
  }
}

export function helpLabel(title: ReactNode) {
  return typeof title === 'string' ? `Ayuda: ${title}` : 'Ayuda sobre esta página'
}
