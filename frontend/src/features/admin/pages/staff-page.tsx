import { useState } from 'react'
import { toast } from 'sonner'
import { PencilIcon, PlusIcon, PowerIcon, Trash2Icon, UserCogIcon, UserMinusIcon } from 'lucide-react'
import { DataTable, type DataColumn } from '@/components/common/data-table'
import { EmptyState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { useAsync } from '@/lib/use-async'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDateTime } from '@/features/portal/lib/labels'
import { getAdminConsoleService } from '../api/admin-console-service'
import type { StaffMember, StaffRole } from '../api/console-types'
import { AdminBoundary, AdminPage, AdminSection, RowActions } from '../components/admin-kit'
import { KEY, reload } from './staff/helpers'
import { MemberSheet } from './staff/member-sheet'
import { RoleChangeSheet } from './staff/role-change-sheet'
import { RolePermissions } from './staff/role-permissions'
import { RoleSheet } from './staff/role-sheet'

type Pending = { kind: 'toggle' | 'remove'; member: StaffMember } | { kind: 'delete-role'; role: StaffRole }

/**
 * `/admin/equipo` (solo root): cuentas de administración y soporte técnico, sus roles y los permisos de cada rol.
 * Gestionar el equipo nunca se delega, para evitar escalada de privilegios.
 */
export default function AdminStaffPage() {
  const members = useAsync(`${KEY}:members`, () => getAdminConsoleService().staffMembers())
  const roles = useAsync(`${KEY}:roles`, () => getAdminConsoleService().staffRoles())
  const permissions = useAsync(`${KEY}:permissions`, () => getAdminConsoleService().staffPermissions())
  const [adding, setAdding] = useState(false)
  const [changingRole, setChangingRole] = useState<StaffMember>()
  const [roleSheet, setRoleSheet] = useState<{ role?: StaffRole } | undefined>()
  const [pending, setPending] = useState<Pending>()
  const roleList = roles.data ?? []

  const memberColumns: DataColumn<StaffMember>[] = [
    {
      id: 'miembro',
      header: 'Miembro',
      rowHeader: true,
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-ap-ink">{row.name ?? row.email}</p>
          <p className="break-all text-sm text-ap-muted">{row.email}</p>
        </div>
      ),
    },
    { id: 'rol', header: 'Rol', cell: (row) => <span className="text-ap-ink">{row.roleName}</span> },
    { id: 'estado', header: 'Estado', cell: (row) => (row.active ? <StatusBadge tone="success">Activo</StatusBadge> : <StatusBadge>Desactivado</StatusBadge>) },
    { id: 'ingreso', header: 'Último ingreso', className: 'hidden md:table-cell', cell: (row) => <span className="ap-ref text-ap-ink">{row.lastLoginAt ? formatDateTime(row.lastLoginAt) : 'Nunca'}</span> },
    {
      id: 'acciones',
      header: 'Acciones',
      actions: true,
      align: 'end',
      cell: (row) => (
        <RowActions
          label={`Acciones para ${row.email}`}
          actions={[
            { label: 'Cambiar rol', icon: <PencilIcon aria-hidden />, onSelect: () => setChangingRole(row) },
            { label: row.active ? 'Desactivar' : 'Activar', icon: <PowerIcon aria-hidden />, onSelect: () => setPending({ kind: 'toggle', member: row }), destructive: row.active },
            { label: 'Quitar del equipo', icon: <UserMinusIcon aria-hidden />, onSelect: () => setPending({ kind: 'remove', member: row }), destructive: true },
          ]}
        />
      ),
    },
  ]

  async function confirm() {
    if (!pending) return
    const service = getAdminConsoleService()
    if (pending.kind === 'toggle') {
      await service.updateStaffMember(pending.member.accountId, { active: !pending.member.active })
      toast.success(pending.member.active ? 'Desactivaste al miembro y cerraste sus sesiones.' : 'Activaste al miembro.')
    } else if (pending.kind === 'remove') {
      await service.removeStaffMember(pending.member.accountId)
      toast.success('Quitaste al miembro del equipo y desactivaste su cuenta.')
    } else if (pending.kind === 'delete-role') {
      await service.deleteStaffRole(pending.role.id)
      toast.success(`Eliminaste el rol ${pending.role.name}.`)
    }
    setPending(undefined)
    reload()
  }

  const confirmText =
    pending?.kind === 'toggle'
      ? pending.member.active
        ? { title: 'Desactivar al miembro', description: 'No podrá ingresar a la consola y se cerrarán sus sesiones.', label: 'Desactivar' }
        : { title: 'Activar al miembro', description: 'Podrá volver a ingresar con los permisos de su rol.', label: 'Activar' }
      : pending?.kind === 'remove'
        ? { title: 'Quitar del equipo', description: 'Se desactiva su cuenta y deja de tener acceso. Queda registrado en la auditoría.', label: 'Quitar' }
        : pending?.kind === 'delete-role'
          ? { title: `Eliminar el rol ${pending.role.name}`, description: 'El rol no tiene miembros. Esta acción no se puede deshacer.', label: 'Eliminar' }
          : undefined

  return (
    <AdminPage
      title="Equipo"
      help="Solo root gestiona estas cuentas."
      actions={
        <Button className="h-11 px-4" onClick={() => setAdding(true)} disabled={roleList.length === 0}>
          <PlusIcon aria-hidden />
          Agregar miembro
        </Button>
      }
    >
      <div className="flex flex-col gap-10">
        <AdminSection id="equipo-miembros" title="Miembros" meta="Los permisos viajan en la sesión: un cambio aplica al volver a ingresar">
          <AdminBoundary result={members} what="el equipo" skeleton={<ListSkeleton rows={4} label="Cargando el equipo" />}>
            {(rows) =>
              rows.length === 0 ? (
                <EmptyState icon={<UserCogIcon />} title="Aún no hay miembros en el equipo" description="Agrega cuentas de administración o soporte técnico y asígnales un rol con los permisos que necesitan.">
                  <Button className="h-11 px-4" onClick={() => setAdding(true)} disabled={roleList.length === 0}>
                    <PlusIcon aria-hidden />
                    Agregar miembro
                  </Button>
                </EmptyState>
              ) : (
                <DataTable caption="Miembros del equipo de la plataforma" columns={memberColumns} rows={rows} getRowId={(row) => row.accountId} />
              )
            }
          </AdminBoundary>
        </AdminSection>

        <AdminSection
          id="equipo-roles"
          title="Roles y permisos"
          meta="Cada rol habilita secciones de la consola"
          actions={
            <Button variant="outline" className="h-11 px-4" onClick={() => setRoleSheet({})} disabled={permissions.data === undefined}>
              <PlusIcon aria-hidden />
              Nuevo rol
            </Button>
          }
        >
          <AdminBoundary result={roles} what="los roles" skeleton={<ListSkeleton rows={4} label="Cargando los roles" />}>
            {(rows) => (
              <ul className="divide-y divide-ap-line border-y border-ap-line">
                {rows.map((role) => (
                  <li key={role.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <p className="flex flex-wrap items-center gap-2 font-semibold text-ap-ink">
                        {role.name}
                        {role.system ? <StatusBadge tone="info">Predefinido</StatusBadge> : null}
                        <span className="ap-ref font-normal text-ap-muted">
                          {role.members} {role.members === 1 ? 'miembro' : 'miembros'}
                        </span>
                      </p>
                      {role.description ? <p className="text-sm text-ap-muted">{role.description}</p> : null}
                      <RolePermissions role={role} />
                    </div>
                    <RowActions
                      label={`Acciones para el rol ${role.name}`}
                      actions={[
                        { label: 'Editar', icon: <PencilIcon aria-hidden />, onSelect: () => setRoleSheet({ role }) },
                        ...(role.system || role.members > 0 ? [] : [{ label: 'Eliminar', icon: <Trash2Icon aria-hidden />, onSelect: () => setPending({ kind: 'delete-role', role }), destructive: true }]),
                      ]}
                    />
                  </li>
                ))}
              </ul>
            )}
          </AdminBoundary>
        </AdminSection>
      </div>

      <MemberSheet open={adding} onOpenChange={setAdding} roles={roleList} />
      <RoleChangeSheet member={changingRole} roles={roleList} onClose={() => setChangingRole(undefined)} />
      {roleSheet ? (
        <RoleSheet key={roleSheet.role?.id ?? 'nuevo'} open role={roleSheet.role} permissions={permissions.data ?? []} onClose={() => setRoleSheet(undefined)} />
      ) : null}
      {pending && confirmText ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setPending(undefined)}
          title={confirmText.title}
          description={confirmText.description}
          confirmLabel={confirmText.label}
          destructive={!(pending.kind === 'toggle' && !pending.member.active)}
          onConfirm={confirm}
        />
      ) : null}
    </AdminPage>
  )
}
