package com.autopartco.backend.storesuite.staff;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

import com.autopartco.backend.core.organization.StaffInvitationView;
import com.autopartco.backend.core.organization.StaffRoles;

public record StaffInvitationResponse(
        UUID id,
        String email,
        @Nullable String roleCode,
        String roleName,
        List<String> permissionCodes,
        LocalDateTime expiresAt,
        boolean expired,
        LocalDateTime createdAt
) {
    static StaffInvitationResponse from(StaffInvitationView invitation) {
        return new StaffInvitationResponse(
                invitation.id(),
                invitation.email(),
                StaffRoles.find(invitation.roleCode()).map(StaffRoles.Definition::code).orElse(null),
                invitation.roleName(),
                invitation.permissionCodes(),
                invitation.expiresAt(),
                !invitation.expiresAt().isAfter(LocalDateTime.now()),
                invitation.createdAt()
        );
    }
}
