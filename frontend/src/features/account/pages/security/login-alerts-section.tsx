import { useState } from 'react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { AccountSection } from '../../account-layout'
import { patchSettings } from '../../api'
import { message, refresh } from './helpers'

export function LoginAlertsSection({ enabled }: { enabled: boolean }) {
  const [value, setValue] = useState(enabled)
  async function toggle(next: boolean) {
    setValue(next)
    try {
      await patchSettings({ security: { loginAlerts: next } })
      refresh()
    } catch (error) {
      setValue(!next)
      toast.error(message(error, 'No pudimos guardar el cambio.'))
    }
  }
  return (
    <AccountSection id="seg-alertas" title="Avisos de inicio de sesión" description="Te escribimos cuando alguien ingresa a tu cuenta desde un dispositivo nuevo.">
      <label className="flex min-h-11 w-fit items-center gap-3 text-sm text-ap-ink">
        <Switch checked={value} onCheckedChange={(next) => void toggle(next)} />
        {value ? 'Activados' : 'Desactivados'}
      </label>
    </AccountSection>
  )
}
