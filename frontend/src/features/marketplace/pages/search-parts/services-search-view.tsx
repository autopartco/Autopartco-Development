import { Container, PageIntro } from '@/components/common/page-header'
import { TabPanel } from '@/components/common/tab-panel'
import { ServiceResults } from '@/features/services/components/service-results'
import { useServiceState } from '@/features/services/hooks'
import { SearchTabs } from '../../components/search/search-tabs'

export function ServicesSearchView() {
  const [state, update] = useServiceState()
  const title = state.q ? `Servicios para “${state.q}”` : 'Todos los servicios'
  return (
    <Container className="py-6 sm:py-8">
      <title>{`${title} | Autopartco`}</title>
      <PageIntro
        crumbs={[{ label: 'Inicio', to: '/' }, { label: 'Buscar' }]}
        label="Catálogo / Servicios"
        title={title}
        description="Los precios «desde» son de referencia y pueden cambiar tras revisar tu vehículo."
        className="mb-6"
      />
      <SearchTabs active="services" />
      <TabPanel group="search" index={2}>
        <ServiceResults state={state} update={update} context="search" />
      </TabPanel>
    </Container>
  )
}
