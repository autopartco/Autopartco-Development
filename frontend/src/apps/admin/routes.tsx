import { Suspense } from 'react'
import { Navigate, type RouteObject } from 'react-router'
import { PageFallback } from '@/app/shared/page-fallback'
import { RouteError } from '@/app/shared/route-error'
import { AdminRoot } from '@/features/admin/layout/admin-root'
import {
  AdminAccountsPage,
  AdminAdsPage,
  AdminApplicationsPage,
  AdminAuditPage,
  AdminCatalogPage,
  AdminCustomersPage,
  AdminModelsPage,
  AdminOrdersPage,
  AdminOverviewPage,
  AdminPaymentRiskPage,
  AdminPaymentsPage,
  AdminPlansPage,
  AdminPromotionsPage,
  AdminQuestionsPage,
  AdminReviewsPage,
  AdminSearchesPage,
  AdminStaffPage,
  AdminStatsPage,
  AdminStoresPage,
} from './pages'

/** App de administración: se añade al router la primera vez que se navega a `/admin` (ver `src/app/apps.ts`). */
export const routes: RouteObject[] = [
{
    // Administración: ROLE_ROOT y el equipo (ROLE_STAFF) según sus permisos PLATFORM_* (la interfaz oculta; el servidor decide).
    path: 'admin',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AdminRoot />
      </Suspense>
    ),
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to="resumen" replace /> },
      { path: 'resumen', element: <AdminOverviewPage /> },
      { path: 'solicitudes', element: <AdminApplicationsPage /> },
      { path: 'auditoria', element: <AdminAuditPage /> },
      { path: 'estadisticas', element: <AdminStatsPage /> },
      { path: 'planes', element: <AdminPlansPage /> },
      { path: 'promociones', element: <AdminPromotionsPage /> },
      { path: 'publicidad', element: <AdminAdsPage /> },
      { path: 'catalogo', element: <AdminCatalogPage /> },
      { path: 'clientes', element: <AdminCustomersPage /> },
      { path: 'busquedas', element: <AdminSearchesPage /> },
      { path: 'resenas', element: <AdminReviewsPage /> },
      { path: 'preguntas', element: <AdminQuestionsPage /> },
      { path: 'pagos-atipicos', element: <AdminPaymentRiskPage /> },
      { path: 'modelos', element: <AdminModelsPage /> },
      { path: 'almacenes', element: <AdminStoresPage /> },
      { path: 'cuentas', element: <AdminAccountsPage /> },
      { path: 'pedidos', element: <AdminOrdersPage /> },
      { path: 'pagos', element: <AdminPaymentsPage /> },
      { path: 'equipo', element: <AdminStaffPage /> },
      // Ruta absoluta: una relativa desde el comodín se anidaría en bucle (/admin/x/resumen/resumen…).
      { path: '*', element: <Navigate to="/admin/resumen" replace /> },
    ],
  },
]
