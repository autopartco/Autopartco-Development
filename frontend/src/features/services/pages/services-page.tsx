import { Container, PAGE_PADDING_CLASS } from '@/components/common/page-header'
import { useShellHandoff } from '@/shell/handoff'
import { ServiceCategories } from '../components/service-categories'
import { ServiceResults } from '../components/service-results'
import { SERVICES_CATEGORIES_SECTION_CLASS, ServicesIntro } from '../components/services-intro'
import { useServiceCategories, useServiceState } from '../hooks'
import { serviceCategoryLabel } from '../lib/categories'
import { servicesDocumentTitle } from '../lib/titles'

/**
 * `/servicios`: categorías (índice con ícono y cantidad), filtros, orden, lista o mapa y paginación. La categoría vive en
 * la URL canónica `/servicios?category=AC`.
 */
export default function ServicesPage() {
  useShellHandoff(true)
  const [state, update] = useServiceState()
  const categories = useServiceCategories(state.cityCode)

  const label = state.category ? serviceCategoryLabel(state.category) : undefined

  return (
    <Container className={PAGE_PADDING_CLASS}>
      <title>{servicesDocumentTitle(label)}</title>
      <ServicesIntro categoryLabel={label} />
      <section aria-labelledby="categorias-servicio-titulo" className={SERVICES_CATEGORIES_SECTION_CLASS}>
        <h2 id="categorias-servicio-titulo" className="ap-index text-ap-ink">
          Categorías
        </h2>
        <ServiceCategories
          categories={categories.data}
          failed={categories.status === 'error'}
          onRetry={categories.retry}
          selected={state.category}
        />
      </section>
      <ServiceResults state={state} update={update} context="page" />
    </Container>
  )
}
