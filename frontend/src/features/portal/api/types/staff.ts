/** Roles predefinidos (`core/organization/StaffRoles`). `OWNER` no se puede asignar. */
export type StaffRoleCode = 'OWNER' | 'ADMIN' | 'SALES' | 'INVENTORY' | 'SUPPORT' | 'MARKETING' | 'WORKSHOP' | 'VIEWER'

export interface StaffMember {
  id: string
  name: string
  surname: string
  email: string
  /** `ACTIVE` o `INACTIVE`. */
  status: string
  roleNames: string[]
  permissionCodes: string[]
  /** Rol predefinido; `null` si tiene un rol heredado a medida. */
  roleCode: StaffRoleCode | null
  owner: boolean
  /** S7: sucursales asignadas (solo cuentan si no es `storeWide`). */
  branchIds?: string[]
  /** S7: Dueño o Administrador, ve todas las sucursales. */
  storeWide?: boolean
}

export interface StaffInvitation {
  id: string
  email: string
  roleCode: StaffRoleCode | null
  roleName: string
  permissionCodes: string[]
  expiresAt: string
  expired: boolean
  createdAt: string
}

/** `GET /stores/{id}/staff` (`StaffResponse`). */
export interface Staff {
  storeId: string
  members: StaffMember[]
  invitations: StaffInvitation[]
}

/** `GET /stores/{id}/staff/roles` (`StaffRoleResponse`). */
export interface StaffRole {
  code: StaffRoleCode
  name: string
  description: string
  permissionCodes: string[]
}

/** `StaffInviteRequest`. */
export interface StaffInviteInput {
  email: string
  roleCode: StaffRoleCode
}

/** `GET /staff-invitations/preview` (`StaffResponse.InvitationPreview`). */
export interface StaffInvitationPreview {
  storeId: string
  storeName: string
  email: string
  roleCode: StaffRoleCode | null
  roleName: string
  permissionCodes: string[]
  accountCreationRequired: boolean
  expiresAt: string
}

/** `InvitationAcceptRequest.AccountDetails`: solo si el correo aún no tiene cuenta. */
export interface StaffInvitationAccount {
  name: string
  surname: string
  identification: string
  dateBirth: string
  numberPhone: string
  password: string
}

/** `StaffResponse.Accepted`. */
export interface StaffInvitationAccepted {
  storeId: string
  storeName: string
  email: string
  roleName: string
}
