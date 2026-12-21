import { lazy } from 'react'

// Pantallas del marketplace, la cuenta y el checkout: cada una se descarga solo cuando se visita.
export const HomePage = lazy(() => import('@/features/marketplace/pages/home-page'))
export const SearchPage = lazy(() => import('@/features/marketplace/pages/search-page'))
export const CategoriesPage = lazy(() => import('@/features/marketplace/pages/categories-page'))
export const CategoryPage = lazy(() => import('@/features/marketplace/pages/category-page'))
export const ProductPage = lazy(() => import('@/features/marketplace/pages/product-page'))
export const StoresPage = lazy(() => import('@/features/marketplace/pages/stores-page'))
export const StorePage = lazy(() => import('@/features/marketplace/pages/store-page'))
export const ServicesPage = lazy(() => import('@/features/services/pages/services-page'))
export const ServicePage = lazy(() => import('@/features/services/pages/service-page'))
export const PrivacyPage = lazy(() => import('@/features/marketplace/pages/privacy-page'))
export const SellPage =lazy(() => import('@/features/marketplace/pages/sell-page'))
export const AboutPage = lazy(() => import('@/features/marketplace/pages/about-page'))

// Cuentas y solicitud de almacén.
export const LoginPage = lazy(() => import('@/features/auth/pages/login-page'))
export const RegisterPage = lazy(() => import('@/features/auth/pages/register-page'))
export const CustomerRegisterPage = lazy(() => import('@/features/auth/pages/customer-register-page'))
export const PasswordRecoveryPage = lazy(() => import('@/features/auth/pages/password-recovery-page'))
export const VerifyEmailPage = lazy(() => import('@/features/auth/pages/verify-email-page'))
export const UnlockAccountPage = lazy(() => import('@/features/auth/pages/unlock-account-page'))
export const WaitlistUnsubscribePage = lazy(() => import('@/features/location/pages/waitlist-unsubscribe-page'))
export const SellerRegisterPage = lazy(() => import('@/features/seller/pages/seller-register-page'))
export const SellerSetupPage = lazy(() => import('@/features/seller/pages/seller-setup-page'))
export const StaffInvitationPage = lazy(() => import('@/features/seller/pages/staff-invitation-page'))

// Carrito, pago y confirmación del pedido.
export const CartPage = lazy(() => import('@/features/cart/pages/cart-page'))
export const CheckoutPage = lazy(() => import('@/features/checkout/pages/checkout-page'))
export const OrderResultPage = lazy(() => import('@/features/checkout/pages/order-result-page'))

// Beneficios del comprador (promociones para su segmento).
export const BenefitsPage = lazy(() => import('@/features/benefits/pages/benefits-page'))

// Mis pedidos y seguimiento del comprador.
export const OrdersPage = lazy(() => import('@/features/orders/pages/orders-page'))
export const NotificationsPage = lazy(() => import('@/features/notifications/notifications-page'))
export const AccountOverviewPage = lazy(() => import('@/features/account/pages/overview-page'))
export const AccountProfilePage = lazy(() => import('@/features/account/pages/profile-page'))
export const AccountSecurityPage = lazy(() => import('@/features/account/pages/security-page'))
export const AccountAddressesPage = lazy(() => import('@/features/account/pages/addresses-page'))
export const AccountPreferencesPage = lazy(() => import('@/features/account/pages/preferences-page'))
export const AccountPrivacyPage = lazy(() => import('@/features/account/pages/privacy-page'))
export const BookingsPage = lazy(() => import('@/features/account/pages/bookings-page'))
export const BookingDetailPage = lazy(() => import('@/features/account/pages/booking-detail-page'))
export const OrderDetailPage = lazy(() => import('@/features/orders/pages/order-detail-page'))
// Reseñas pendientes del comprador (enlace del correo de invitación: /cuenta/calificar?pedido=).
export const RatePage = lazy(() => import('@/features/reviews/pages/rate-page'))

// Reseñas en el portal del almacén y en la moderación del admin.


