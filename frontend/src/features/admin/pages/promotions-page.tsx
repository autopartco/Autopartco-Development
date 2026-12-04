import { invalidateAsync } from '@/lib/use-async'
import { getMarketplaceService } from '@/features/marketplace/api/marketplace-service'
import { PromotionsManager } from '@/features/portal/components/promotions-manager'
import type { PromotionConfig } from '@/features/portal/lib/promotion-config'
import { PLATFORM_AUDIENCES } from '@/features/portal/lib/promotions'
import { lazyAdminPromotionService } from '../api/admin-promotion-service'
import { AdminPage } from '../components/admin-kit'
import { ADMIN_CACHE_PREFIX } from '../hooks'

const CACHE_KEY = `${ADMIN_CACHE_PREFIX}promotions`

/** Promociones de plataforma: aplican a los productos de todos los almacenes. Solo ROOT. */
const CONFIG: PromotionConfig = {
  scope: 'PLATFORM',
  storeId: '',
  service: lazyAdminPromotionService,
  cacheKey: CACHE_KEY,
  audiences: PLATFORM_AUDIENCES,
  platformAudienceAllowed: true,
  targetTypes: ['ALL', 'CATEGORY', 'MANUFACTURER', 'ATTRIBUTE'],
  canCreate: true,
  canUpdate: true,
  canDelete: true,
  loadTargetOptions: async () => {
    const options = await (await getMarketplaceService()).getFilterOptions()
    return {
      products: [],
      categories: options.categories.map((category) => ({ id: category.id, label: category.name })),
      manufacturers: options.brands.map((brand) => ({ id: brand.id, label: brand.name })),
    }
  },
  invalidate: () => invalidateAsync(CACHE_KEY),
}

/** `/admin/promociones`: promociones de plataforma con audiencia (todos o clientes frecuentes) y resultados. */
export default function AdminPromotionsPage() {
  return (
    <AdminPage
      title="Promociones"
      help="Elige si los ve cualquier comprador o solo los clientes frecuentes."
    >
      <PromotionsManager config={CONFIG} />
    </AdminPage>
  )
}
