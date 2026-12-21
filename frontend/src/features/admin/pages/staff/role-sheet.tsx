import { useState } from 'react'
import { toast } from 'sonner'
import { FormAlert, TextField } from '@/components/common/form-fields'
import { TextAreaField } from '@/components/common/form-controls'
import { Checkbox } from '@/components/ui/checkbox'
import { getAdminConsoleService } from '../../api/admin-console-service'
import type { PlatformPermission, StaffPermission, StaffRole } from '../../api/console-types'
import { FormSheet } from '../../components/admin-kit'
import { PERMISSION_LABEL } from '../../lib/console-labels'
import { reload } from './helpers'

/** Alta y edición de roles: nombre, descripción y permisos (casillas con la descripción del servidor). */
export function RoleSheet({ open, role, permissions, onClose }: { open: boolean; role?: StaffRole; permissions: StaffPermission[]; onClose: () => void }) {
  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [selected, setSelected] = useState<PlatformPermission[]>(role?.permissions ?? [])
  const [error, setError] = useState<string>()
  return (
    <FormSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={role ? `Editar ${role.name}` : 'Nuevo rol'}
      description={role?.system ? 'Rol predefinido: puedes cambiar su nombre y permisos, pero no eliminarlo.' : 'Elige qué secciones de la consola puede usar este rol.'}
      submitLabel={role ? 'Guardar rol' : 'Crear rol'}
      what="el rol"
      onSubmit={async () => {
        if (!name.trim()) {
          setError('Escribe el nombre del rol.')
          return false
        }
        if (selected.length === 0) {
          setError('Elige al menos un permiso.')
          return false
        }
        setError(undefined)
        const input = { name: name.trim(), description: description.trim() || undefined, permissions: selected }
        const service = getAdminConsoleService()
        if (role) await service.updateStaffRole(role.id, input)
        else await service.createStaffRole(input)
        toast.success(role ? `Guardaste el rol ${input.name}. Sus miembros reciben los permisos al volver a ingresar.` : `Creaste el rol ${input.name}.`)
        reload()
      }}
    >
      {error ? <FormAlert title="Revisa el rol">{error}</FormAlert> : null}
      <TextField id="rol-nombre" label="Nombre" maxLength={100} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} required />
      <TextAreaField id="rol-descripcion" label="Descripción" optional maxLength={255} rows={2} value={description} onChange={(event) => setDescription(event.target.value)} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-ap-ink">Permisos</legend>
        {permissions.map((permission) => {
          const id = `permiso-${permission.code}`
          return (
            <label key={permission.code} htmlFor={id} className="flex min-h-11 items-start gap-3 rounded-md border border-ap-line px-3 py-2.5 text-sm hover:bg-ap-paper">
              <Checkbox
                id={id}
                checked={selected.includes(permission.code)}
                onCheckedChange={(checked) => setSelected((current) => (checked ? [...current, permission.code] : current.filter((code) => code !== permission.code)))}
              />
              <span className="flex flex-col">
                <span className="font-semibold text-ap-ink">{PERMISSION_LABEL[permission.code] ?? permission.code}</span>
                <span className="text-ap-muted">{permission.description}</span>
              </span>
            </label>
          )
        })}
      </fieldset>
    </FormSheet>
  )
}
