import type { MarketplaceService } from '../types'
import { createCatalogApi } from './catalog-api'
import { createHttpContext } from './context'
import { createReviewsApi } from './reviews-api'
import { createSearchApi } from './search-api'
import { createServicesApi } from './services-api'
import { createStoresApi } from './stores-api'

/**
 * Implementación contra el backend real. Usa SOLO los endpoints públicos existentes
 * (marketplace/catalog/ProductBrowseController y marketplace/stores/StoreBrowseController).
 * `baseUrl` incluye el prefijo `ApiPaths.BASE` (`/api/v1`). Todas estas rutas son públicas
 * (`WebSecurityConfig.PUBLIC_ROUTES`).
 */
export function createHttpMarketplaceService(baseUrl: string): MarketplaceService {
  const ctx = createHttpContext(baseUrl)

  return {
    capabilities: {
      // El servidor solo filtra por vehículo (makeId/modelId/versionId); los universales aparecen siempre.
      // El servidor filtra por texto (q). TODO(api): no hay otros filtros ni orden. La paginación sí (page/size).
      textSearch: true,
      sorting: false,
      pagination: true,
      // `storeId` lo filtra el servidor (perfil de la tienda y «Ver más repuestos de esta tienda»).
      filters: new Set(['vehicle', 'store']),
    },

    ...createSearchApi(ctx),
    ...createCatalogApi(ctx),
    ...createStoresApi(ctx),
    ...createServicesApi(ctx),
    ...createReviewsApi(ctx),
  }
}
