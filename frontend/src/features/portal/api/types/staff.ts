import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/** Roles predefinidos (`core/organization/StaffRoles`). `OWNER` no se puede asignar. */
export type StaffRoleCode = 'OWNER' | 'ADMIN' | 'SALES' | 'INVENTORY' | 'SUPPORT' | 'MARKETING' | 'WORKSHOP' | 'VIEWER'

/**
 * Miembro del equipo. `status`: `ACTIVE` o `INACTIVE`. `roleCode`: rol predefinido; `null` si tiene un rol heredado
 * a medida. `branchIds` solo cuenta si no es `storeWide` (Dueño o Administrador, ven todas las sucursales).
 */
export type StaffMember = Omit<Schemas['StaffResponseMember'], 'roleCode'> & { roleCode: StaffRoleCode | null }

export type StaffInvitation = Omit<Schemas['StaffInvitationResponse'], 'roleCode'> & { roleCode: StaffRoleCode | null }

/** `GET /stores/{id}/staff` (`StaffResponse`). */
export interface Staff {
  storeId: string
  members: StaffMember[]
  invitations: StaffInvitation[]
}

/** `GET /stores/{id}/staff/roles` (`StaffRoleResponse`). */
export type StaffRole = Omit<Schemas['StaffRoleResponse'], 'code'> & { code: StaffRoleCode }

/** `StaffInviteRequest`. */
export type StaffInviteInput = Omit<Schemas['StaffInviteRequest'], 'roleCode'> & { roleCode: StaffRoleCode }

/** `GET /staff-invitations/preview` (`StaffResponse.InvitationPreview`). */
export type StaffInvitationPreview = Omit<Schemas['StaffResponseInvitationPreview'], 'roleCode'> & {
  roleCode: StaffRoleCode | null
}

/** `InvitationAcceptRequest.AccountDetails`: solo si el correo aún no tiene cuenta. */
export type StaffInvitationAccount = Schemas['InvitationAcceptRequestAccountDetails']

/** `StaffResponse.Accepted`. */
export type StaffInvitationAccepted = Schemas['StaffResponseAccepted']
