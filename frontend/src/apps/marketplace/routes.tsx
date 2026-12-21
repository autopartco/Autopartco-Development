import type { RouteObject } from 'react-router'
import NotFoundPage from '@/features/marketplace/pages/not-found-page'
import {
  AboutPage,
  BenefitsPage,
  BookingDetailPage,
  BookingsPage,
  CartPage,
  CategoriesPage,
  CategoryPage,
  CheckoutPage,
  CustomerRegisterPage,
  HomePage,
  LoginPage,
  OrderDetailPage,
  RatePage,
  OrderResultPage,
  OrdersPage,
  NotificationsPage,
  AccountOverviewPage,
  AccountProfilePage,
  AccountSecurityPage,
  AccountAddressesPage,
  AccountPreferencesPage,
  AccountPrivacyPage,
  PasswordRecoveryPage,
  PrivacyPage,
  ProductPage,
  RegisterPage,
  SearchPage,
  SellerRegisterPage,
  SellerSetupPage,
  ServicePage,
  ServicesPage,
  StaffInvitationPage,
  SellPage,
  StorePage,
  StoresPage,
  VerifyEmailPage,
  UnlockAccountPage,
  WaitlistUnsubscribePage,
} from './pages'
import { RequireSession } from '@/features/auth/components/require-session'
import { AccountLayout } from '@/features/account/account-layout'
import { GuestOnly } from '@/features/auth/components/guest-only'
import { LegacyRedirect } from '@/app/shared/legacy-redirect'
import { PageFallback } from '@/app/shared/page-fallback'
import { RootLayout } from './layout/root-layout'
import { RouteError } from '@/app/shared/route-error'

/** App del marketplace (público, cuenta y checkout): se añade al router al entrar por cualquier URL que no sea del portal ni del admin (ver `src/app/apps.ts`). */
export const routes: RouteObject[] = [
{
    element: <RootLayout />,
    // Red de seguridad: si falla la propia carcasa (cabecera o pie), se muestra la página
    // de error de Autopartco en lugar de la pantalla por defecto de React Router.
    errorElement: <RouteError />,
    children: [
      {
        // Ruta sin path: los errores se muestran dentro del layout (con cabecera y pie).
        errorElement: <RouteError />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'buscar', element: <SearchPage /> },
          { path: 'categorias', element: <CategoriesPage /> },
          { path: 'categoria/:slug', element: <CategoryPage /> },
          { path: 'producto/:id', element: <ProductPage /> },
          // Servicios: sección propia (?category=AC es la URL canónica por categoría) y detalle.
          { path: 'servicios', element: <ServicesPage /> },
          { path: 'servicio/:id', element: <ServicePage /> },
          { path: 'tiendas', element: <StoresPage /> },
          // Perfil público del almacén (GET /marketplace/stores/{id}).
          { path: 'tiendas/:storeId', element: <StorePage /> },
          // Carrito (localStorage) y pago (POST /marketplace/orders; Wompi o SIMULATED en desarrollo).
          { path: 'carrito', element: <CartPage /> },
          { path: 'checkout', element: <CheckoutPage /> },
          // Vuelta de Wompi (`?id=&env=`): exige sesión y consulta el estado al servidor; sin sesión vuelve aquí con los parámetros.
          { path: 'pedido/:id/resultado', element: <RequireSession fallback={<PageFallback />}><OrderResultPage /></RequireSession> },
          // Mis pedidos (GET /me/orders): exigen sesión; el servidor solo devuelve los del titular.
          { path: 'mis-pedidos', element: <RequireSession fallback={<PageFallback />}><OrdersPage /></RequireSession> },
          // Beneficios del comprador (GET /marketplace/me/benefits): exigen sesión.
          { path: 'mis-beneficios', element: <RequireSession fallback={<PageFallback />}><BenefitsPage /></RequireSession> },
          { path: 'mis-pedidos/:id', element: <RequireSession fallback={<PageFallback />}><OrderDetailPage /></RequireSession> },
          // Mis citas de servicios (GET /bookings): exigen sesión; el servidor solo devuelve las del titular.
          { path: 'mis-citas', element: <RequireSession fallback={<PageFallback />}><BookingsPage /></RequireSession> },
          { path: 'mis-citas/:id', element: <RequireSession fallback={<PageFallback />}><BookingDetailPage /></RequireSession> },
          // Reseñas pendientes (GET /account/reviews/pending); el correo de invitación enlaza con ?pedido=.
          {
            path: 'cuenta',
            element: <RequireSession fallback={<PageFallback />}><AccountLayout /></RequireSession>,
            children: [
              { index: true, element: <AccountOverviewPage /> },
              { path: 'perfil', element: <AccountProfilePage /> },
              { path: 'seguridad', element: <AccountSecurityPage /> },
              { path: 'direcciones', element: <AccountAddressesPage /> },
              { path: 'preferencias', element: <AccountPreferencesPage /> },
              { path: 'privacidad', element: <AccountPrivacyPage /> },
            ],
          },
          { path: 'cuenta/notificaciones', element: <RequireSession fallback={<PageFallback />}><NotificationsPage /></RequireSession> },
          { path: 'cuenta/calificar', element: <RequireSession fallback={<PageFallback />}><RatePage /></RequireSession> },
          // Almacenes: landing y solicitud (POST /store-applications).
          { path: 'somos', element: <AboutPage /> },
          { path: 'privacidad', element: <PrivacyPage /> },
          { path: 'vender', element: <SellPage /> },
          { path: 'vender/registro', element: <SellerRegisterPage /> },
          // Enlace del correo de aprobación (sin token): la página exige sesión y redirige a /ingresar si no hay.
          { path: 'seller/setup', element: <SellerSetupPage /> },
          // Enlace del correo de invitación al equipo (StaffInvitationMailer): público, con `#token=`.
          { path: 'seller/invitation', element: <StaffInvitationPage /> },
          // Cuentas (core/identity/web/AuthController).
          { path: 'ingresar', element: <LoginPage /> },
          // Solo invitados: con sesión activa se redirige al inicio.
          { path: 'registro', element: <GuestOnly><RegisterPage /></GuestOnly> },
          { path: 'registro/cliente', element: <GuestOnly><CustomerRegisterPage /></GuestOnly> },
          { path: 'recuperar-contrasena', element: <GuestOnly><PasswordRecoveryPage /></GuestOnly> },
          // El correo de verificación del backend enlaza a `{APP_FRONTEND_BASE_URL}/verify-email#token=`.
          { path: 'verify-email', element: <VerifyEmailPage /> },
          // Correo de desbloqueo tras intentos fallidos (AccountUnlockService): `#token=`.
          { path: 'desbloquear-cuenta', element: <UnlockAccountPage /> },
          // Baja de la lista de espera de cobertura (correo «Ya hay almacenes cerca»): `#token=`.
          { path: 'avisos/baja', element: <WaitlistUnsubscribePage /> },
          // Alias antiguo: conserva el token del enlace (`?token=` o `#token=`).
          { path: 'verificar-correo', element: <LegacyRedirect to="/verify-email" /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]
