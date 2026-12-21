import { StatusBadge } from '@/components/common/status-badge'
import type { StaffRole } from '../../api/console-types'
import { PERMISSION_LABEL } from '../../lib/console-labels'

export function RolePermissions({ role }: { role?: StaffRole }) {
  if (!role) return null
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={`Permisos de ${role.name}`}>
      {role.permissions.map((permission) => (
        <li key={permission}>
          <StatusBadge>{PERMISSION_LABEL[permission] ?? permission}</StatusBadge>
        </li>
      ))}
    </ul>
  )
}
