import { PageIntro, type Crumb } from '@/components/common/page-header'
import { SERVICES_PATH } from '../lib/paths'
import { SERVICES_TITLE } from '../lib/titles'

/**
 * Encabezado de `/servicios` (y de `/servicios?category=…` con `categoryLabel`). Su entrada («Alineación, cambio de
 * aceite,…») es el elemento LCP de la ruta: la página y la carcasa del build (`src/shell/views.tsx`) lo comparten para
 * que mida igual.
 */
export function ServicesIntro({ categoryLabel }: { categoryLabel?: string }) {
  const crumbs: Crumb[] = [{ label: 'Inicio', to: '/' }]
  if (categoryLabel) crumbs.push({ label: 'Servicios', to: SERVICES_PATH }, { label: categoryLabel })
  else crumbs.push({ label: 'Servicios' })
  return (
    <PageIntro
      crumbs={crumbs}
      label={categoryLabel ? 'Servicios / Categoría' : 'Servicios / Talleres'}
      title={categoryLabel ?? SERVICES_TITLE}
      description="Alineación, cambio de aceite, diagnóstico, instalación y más. Compara talleres cercanos, agenda cuando el taller lo permite o escríbele por WhatsApp. Los precios «desde» son de referencia y pueden cambiar tras revisar tu vehículo."
      className="mb-6"
    />
  )
}

/** Sección de categorías bajo el encabezado (clases compartidas con la carcasa). */
export const SERVICES_CATEGORIES_SECTION_CLASS = 'mb-8 flex flex-col gap-3 sm:mb-10'
