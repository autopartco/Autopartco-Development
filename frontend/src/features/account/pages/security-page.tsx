import { ErrorState } from '@/components/common/states'
import { Skeleton } from '@/components/ui/skeleton'
import { useAsync } from '@/lib/use-async'
import { getProfile, getSettings, listIdentities } from '../api'
import { EmailSection } from './security/email-section'
import { IdentitiesSection } from './security/identities-section'
import { LoginAlertsSection } from './security/login-alerts-section'
import { PasswordSection } from './security/password-section'
import { SessionsSection } from './security/sessions-section'
import { TwoFactorSection } from './security/two-factor-section'

/** `/cuenta/seguridad`: contraseña, correo, 2FA, avisos de ingreso, sesiones y Google. */
export default function AccountSecurityPage() {
  const profile = useAsync('portal:account:profile', getProfile)
  const settings = useAsync('portal:account:settings', getSettings)
  const identities = useAsync('portal:account:identities', listIdentities)
  if (profile.status === 'error' || settings.status === 'error') {
    return <ErrorState title="No pudimos cargar tu seguridad" onRetry={() => (profile.retry(), settings.retry())} />
  }
  if (!profile.data || !settings.data) {
    return (
      <div className="flex flex-col gap-4" aria-hidden>
        <Skeleton className="h-40 max-w-md" />
        <Skeleton className="h-32 max-w-md" />
      </div>
    )
  }
  const social = (identities.data?.length ?? 0) > 0
  return (
    <div className="flex flex-col">
      <PasswordSection email={profile.data.email} passwordSet={profile.data.passwordSet !== false} />
      <EmailSection email={profile.data.email} passwordSet={profile.data.passwordSet !== false} />
      <TwoFactorSection key={String(settings.data.security.twoFactor.enabled)} enabled={settings.data.security.twoFactor.enabled} social={social} />
      <LoginAlertsSection key={`alertas-${String(settings.data.security.loginAlerts)}`} enabled={settings.data.security.loginAlerts} />
      <SessionsSection />
      <IdentitiesSection passwordSet={profile.data.passwordSet !== false} />
    </div>
  )
}