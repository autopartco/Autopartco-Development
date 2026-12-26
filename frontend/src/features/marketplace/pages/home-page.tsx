import { FeaturedTabsSection } from '../home/featured-tabs'
import { HomeHero } from '../home/home-hero'
import { HOME_DOCUMENT_TITLE } from '../home/home-hero-layout'
import { QuickAccessSection, SellersSection } from '../home/home-sections'
import { useHomeData } from '../home/use-home-query'
import { useShellHandoff } from '@/shell/handoff'

/**
 * Inicio: hero (buscador, vehículo, garantías y mapa), categorías, destacados con pestañas y vendedores.
 * Una sola llamada (`/marketplace/home`) alimenta las secciones.
 */
export default function HomePage() {
  useShellHandoff(true)
  const home = useHomeData()
  return (
    <>
      <title>{HOME_DOCUMENT_TITLE}</title>
      <HomeHero />
      <QuickAccessSection home={home} />
      <FeaturedTabsSection home={home} />
      <SellersSection />
    </>
  )
}
