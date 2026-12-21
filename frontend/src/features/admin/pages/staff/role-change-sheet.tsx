import { useState } from 'react'
import { toast } from 'sonner'
import { SelectField } from '@/components/common/form-controls'
import { getAdminConsoleService } from '../../api/admin-console-service'
import type { StaffMember, StaffRole } from '../../api/console-types'
import { FormSheet } from '../../components/admin-kit'
import { reload } from './helpers'
import { RolePermissions } from './role-permissions'

/** Cambio de rol de un miembro. Al guardar se cierran sus sesiones para que los permisos nuevos apliquen al ingresar. */
export function RoleChangeSheet({ member, roles, onClose }: { member?: StaffMember; roles: StaffRole[]; onClose: () => void }) {
  const [roleId, setRoleId] = useState('')
  const current = roleId || member?.roleId || ''
  return (
    <FormSheet
      open={member !== undefined}
      onOpenChange={(open) => {
        if (!open) {
          setRoleId('')
          onClose()
        }
      }}
      title="Cambiar rol"
      description={`${member?.name ?? member?.email ?? ''}: al guardar se cierran sus sesiones y recibe los permisos nuevos al volver a ingresar.`}
      submitLabel="Guardar rol"
      what="el rol"
      onSubmit={async () => {
        if (!member || current === member.roleId) return
        await getAdminConsoleService().updateStaffMember(member.accountId, { roleId: current })
        toast.success(`Cambiaste el rol de ${member.name ?? member.email}.`)
        setRoleId('')
        reload()
      }}
    >
      <SelectField id="cambio-rol" label="Rol" options={roles.map((role) => ({ value: role.id, label: role.name }))} value={current} onChange={(event) => setRoleId(event.target.value)} />
      <RolePermissions role={roles.find((role) => role.id === current)} />
    </FormSheet>
  )
}
