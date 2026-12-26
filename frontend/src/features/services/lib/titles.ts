/** Título de `/servicios` sin categoría (encabezado y documento; lo comparte la carcasa del build). */
export const SERVICES_TITLE = 'Servicios para tu vehículo'

export function servicesDocumentTitle(categoryLabel?: string) {
  return `${categoryLabel ?? SERVICES_TITLE} | Autopartco`
}
