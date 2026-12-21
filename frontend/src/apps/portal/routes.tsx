import { Suspense } from 'react'
import { Navigate, type RouteObject } from 'react-router'
import { PageFallback } from '@/app/shared/page-fallback'
import { RouteError } from '@/app/shared/route-error'
import { PortalLayout } from '@/features/portal/components/portal-layout'
import { RequirePermission } from '@/features/portal/components/require-permission'
import { PortalRoot } from '@/features/portal/layout/portal-root'
import {
  PortalAdsCampaignFormPage,
  PortalAdsCampaignStatsPage,
  PortalAdsCampaignsPage,
  PortalAdsPaymentResultPage,
  PortalAlertsPage,
  PortalApplicationPage,
  PortalBookingsPage,
  PortalBranchesPage,
  PortalIndexPage,
  PortalIntelligenceAssociationsPage,
  PortalIntelligenceCustomersPage,
  PortalIntelligenceForecastPage,
  PortalIntelligenceProductsPage,
  PortalIntelligenceReportsPage,
  PortalIntelligenceStockoutPage,
  PortalIntelligenceVisibilityPage,
  PortalInventoryMovementsPage,
  PortalInventoryPage,
  PortalInventoryTransfersPage,
  PortalOrderDetailPage,
  PortalOrdersPage,
  PortalOverviewPage,
  PortalPaymentResultPage,
  PortalPlanPage,
  PortalProductFormPage,
  PortalProductsPage,
  PortalPromotionsPage,
  PortalQuestionsPage,
  PortalReviewsPage,
  PortalSalesPage,
  PortalServicesPage,
  PortalSettingsPage,
  PortalStorePage,
  PortalTeamPage,
} from './pages'
import { PortalHomeRedirect } from './portal-home-redirect'

/** App del portal del almacén: se añade al router la primera vez que se navega a `/portal` (ver `src/app/apps.ts`). */
export const routes: RouteObject[] = [
  {
    // Portal del almacén: su propia carcasa (sin cabecera ni pie del marketplace) y sesión obligatoria.
    // El cliente solo oculta navegación; cada petición la autoriza el servidor.
    path: 'portal',
    element: (
      <Suspense fallback={<PageFallback />}>
        <PortalRoot />
      </Suspense>
    ),
    errorElement: <RouteError />,
    children: [
      { index: true, element: <PortalIndexPage /> },
      // Retorno de Wompi tras pagar la suscripción (`?id=&env=`): consulta el estado al servidor.
      { path: 'pago/resultado', element: <PortalPaymentResultPage /> },
      // Retorno de Wompi tras pagar una campaña (`?id=`): sincroniza y consulta el estado al servidor.
      { path: 'publicidad/pago', element: <PortalAdsPaymentResultPage /> },
      // Estado de la solicitud de almacén (`GET /me/store-applications`).
      { path: 'solicitud', element: <PortalApplicationPage /> },
      {
        path: ':storeId',
        element: <PortalLayout />,
        children: [
          // La sección por defecto no es fija: si no hay acceso a Inicio, RequirePermission redirige.
          { index: true, element: <Navigate to="inicio" replace /> },
          { path: 'inicio', element: <RequirePermission permission="STORE_READ"><PortalOverviewPage /></RequirePermission> },
          { path: 'ventas', element: <RequirePermission permission="ORDER_READ"><PortalSalesPage /></RequirePermission> },
          { path: 'inventario', element: <RequirePermission permission="PRODUCT_READ"><PortalInventoryPage /></RequirePermission> },
          { path: 'inventario/movimientos', element: <RequirePermission permission="PRODUCT_READ"><PortalInventoryMovementsPage /></RequirePermission> },
          { path: 'inventario/transferencias', element: <RequirePermission permission="PRODUCT_READ"><PortalInventoryTransfersPage /></RequirePermission> },
          { path: 'inteligencia', element: <RequirePermission permission="ANALYTICS_READ"><PortalIntelligenceReportsPage /></RequirePermission> },
          { path: 'inteligencia/clientes', element: <RequirePermission permission="ANALYTICS_READ"><PortalIntelligenceCustomersPage /></RequirePermission> },
          { path: 'inteligencia/productos', element: <RequirePermission permission="ANALYTICS_READ"><PortalIntelligenceProductsPage /></RequirePermission> },
          { path: 'inteligencia/se-compran-juntos', element: <RequirePermission permission="ANALYTICS_READ"><PortalIntelligenceAssociationsPage /></RequirePermission> },
          { path: 'inteligencia/visibilidad', element: <RequirePermission permission="ANALYTICS_READ"><PortalIntelligenceVisibilityPage /></RequirePermission> },
          { path: 'inteligencia/proyeccion', element: <RequirePermission permission="ANALYTICS_READ"><PortalIntelligenceForecastPage /></RequirePermission> },
          { path: 'inteligencia/riesgo-agotamiento', element: <RequirePermission permission="ANALYTICS_READ"><PortalIntelligenceStockoutPage /></RequirePermission> },
          { path: 'productos', element: <RequirePermission permission="PRODUCT_READ"><PortalProductsPage /></RequirePermission> },
          { path: 'productos/nuevo', element: <RequirePermission permission="PRODUCT_CREATE"><PortalProductFormPage /></RequirePermission> },
          { path: 'productos/:productId', element: <RequirePermission permission="PRODUCT_READ"><PortalProductFormPage /></RequirePermission> },
          { path: 'pedidos', element: <RequirePermission permission="ORDER_READ"><PortalOrdersPage /></RequirePermission> },
          { path: 'pedidos/:saleId', element: <RequirePermission permission="ORDER_READ"><PortalOrderDetailPage /></RequirePermission> },
          { path: 'promociones', element: <RequirePermission permission="PROMOTION_READ"><PortalPromotionsPage /></RequirePermission> },
          { path: 'publicidad', element: <RequirePermission permission={['STORE_UPDATE', 'ANALYTICS_READ']}><PortalAdsCampaignsPage /></RequirePermission> },
          { path: 'publicidad/nueva', element: <RequirePermission permission="STORE_UPDATE"><PortalAdsCampaignFormPage /></RequirePermission> },
          { path: 'publicidad/:campaignId/editar', element: <RequirePermission permission="STORE_UPDATE"><PortalAdsCampaignFormPage /></RequirePermission> },
          { path: 'publicidad/:campaignId/estadisticas', element: <RequirePermission permission="ANALYTICS_READ"><PortalAdsCampaignStatsPage /></RequirePermission> },
          // El correo de alertas enlaza aquí: /portal/{storeId}/alertas
          { path: 'alertas', element: <RequirePermission permission="STORE_READ"><PortalAlertsPage /></RequirePermission> },
          { path: 'resenas', element: <RequirePermission permission="STORE_READ"><PortalReviewsPage /></RequirePermission> },
          { path: 'preguntas', element: <RequirePermission permission="STORE_READ"><PortalQuestionsPage /></RequirePermission> },
          { path: 'servicios', element: <RequirePermission permission="STORE_READ"><PortalServicesPage /></RequirePermission> },
          { path: 'citas', element: <RequirePermission permission="BOOKING_READ"><PortalBookingsPage /></RequirePermission> },
          { path: 'configuracion', element: <RequirePermission permission="STORE_UPDATE"><PortalSettingsPage /></RequirePermission> },
          { path: 'sucursales',element: <RequirePermission permission="BRANCH_READ"><PortalBranchesPage /></RequirePermission> },
          { path: 'equipo', element: <RequirePermission permission="COLLABORATOR_READ"><PortalTeamPage /></RequirePermission> },
          { path: 'tienda', element: <RequirePermission permission="STORE_READ"><PortalStorePage /></RequirePermission> },
          { path: 'plan', element: <RequirePermission permission="STORE_READ"><PortalPlanPage /></RequirePermission> },
          { path: '*', element: <PortalHomeRedirect /> },
        ],
      },
    ],
  },
]
