import { apiRequest } from '@/lib/api'
import { withLegacyGet } from '@/lib/legacy-token-route'
import type { StaffService } from '../staff-service'
import type { Staff, StaffInvitation, StaffInvitationAccepted, StaffInvitationPreview, StaffRole } from '../types'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

/** `storesuite/staff/StaffController` y `StaffInvitationPublicController`. */
export function createHttpStaffService(): StaffService {
  const invitation = (storeId: string, id: string, suffix: string) =>
    storePath(storeId, `/staff/invitations/${encodeURIComponent(id)}${suffix}`)
  const member = (storeId: string, id: string, suffix: string) =>
    storePath(storeId, `/staff/members/${encodeURIComponent(id)}${suffix}`)

  return {
    list: (storeId) => authRequest<Staff>(storePath(storeId, '/staff')),
    roles: (storeId) => authRequest<StaffRole[]>(storePath(storeId, '/staff/roles')),
    invite: (storeId, input) =>
      authRequest<StaffInvitation>(storePath(storeId, '/staff/invitations'), { method: 'POST', body: input }),
    resend: (storeId, invitationId) =>
      authRequest<StaffInvitation>(invitation(storeId, invitationId, '/resend'), { method: 'POST' }),
    async revoke(storeId, invitationId) {
      await authRequest(invitation(storeId, invitationId, '/revoke'), { method: 'PATCH' })
    },
    async changeRole(storeId, memberId, roleCode) {
      await authRequest(member(storeId, memberId, '/role'), { method: 'PATCH', body: { roleCode } })
    },
    async assignBranches(storeId, memberId, branchIds) {
      await authRequest(member(storeId, memberId, '/branches'), { method: 'PUT', body: { branchIds } })
    },
    async setActive(storeId, memberId, active) {
      await authRequest(member(storeId, memberId, active ? '/reactivate' : '/deactivate'), { method: 'PATCH' })
    },
    previewInvitation: (token) =>
      withLegacyGet(
        () => apiRequest<StaffInvitationPreview>('/staff-invitations/preview', { method: 'POST', body: { token } }),
        () => apiRequest<StaffInvitationPreview>(`/staff-invitations/preview?token=${encodeURIComponent(token)}`),
      ),
    acceptInvitation: (token, account) =>
      apiRequest<StaffInvitationAccepted>('/staff-invitations/accept', { method: 'POST', body: { token, account } }),
  }
}
