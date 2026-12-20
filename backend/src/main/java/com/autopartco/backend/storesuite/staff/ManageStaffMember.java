package com.autopartco.backend.storesuite.staff;

import java.util.Locale;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.core.billing.PlanEntitlements;
import com.autopartco.backend.core.billing.PlanEntitlements.Capacity;
import com.autopartco.backend.core.identity.AccountLookup;
import com.autopartco.backend.core.organization.StaffDirectory;
import com.autopartco.backend.core.organization.StaffInvitations;
import com.autopartco.backend.core.organization.StaffRoles;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;
import com.autopartco.backend.core.organization.StoreService;

import lombok.AllArgsConstructor;

/**
 * Cambio de rol, desactivación y reactivación de un colaborador. Requiere {@code COLLABORATOR_MANAGE}; nunca actúa
 * sobre el propietario ni sobre quien hace la petición. Reactivar vuelve a ocupar cupo de usuarios del plan.
 */
@Service
@AllArgsConstructor
public class ManageStaffMember {
    private final StoreAccess storeAccess;
    private final StoreService storeService;
    private final AccountLookup accountLookup;
    private final StaffDirectory staffDirectory;
    private final StaffRoles staffRoles;
    private final StaffInvitations staffInvitations;
    private final PlanEntitlements planEntitlements;

    @Transactional
    public void changeRole(UUID storeId, UUID memberId, String email, String roleCode) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.COLLABORATOR_MANAGE);
        StaffRoles.require(roleCode);
        storeService.lockForUpdate(storeId);
        UUID roleId = staffRoles.ensure(storeId, roleCode);
        staffDirectory.changeRole(storeId, memberId, actorPersonId(email), roleId);
    }

    @Transactional
    public boolean setActive(UUID storeId, UUID memberId, String email, boolean active) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.COLLABORATOR_MANAGE);
        storeService.lockForUpdate(storeId);
        if (active) {
            planEntitlements.requireCapacity(storeId, Capacity.USERS, staffInvitations.countPending(storeId) + 1);
        }
        return staffDirectory.setActive(storeId, memberId, actorPersonId(email), active);
    }

    /** Reemplaza las sucursales asignadas a un colaborador (S7). Requiere {@code COLLABORATOR_MANAGE}. */
    @Transactional
    public void assignBranches(UUID storeId, UUID memberId, String email, java.util.Set<UUID> branchIds) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.COLLABORATOR_MANAGE);
        var scope = storeAccess.branchScope(email, storeId);
        if (!scope.storeWide()) {
            // Un gestor con rol a medida y alcance limitado solo reparte sus sucursales y no se asigna a sí mismo.
            if (staffDirectory.isCollaborator(storeId, memberId, actorPersonId(email))) {
                throw new com.autopartco.backend.shared.error.ForbiddenException("SELF_BRANCH_ASSIGNMENT",
                        "No puedes cambiar tus propias sucursales.");
            }
            branchIds.forEach(scope::filter);
        }
        staffDirectory.assignBranches(storeId, memberId, branchIds);
    }

    private UUID actorPersonId(String email) {
        return accountLookup.requireByEmail(email.trim().toLowerCase(Locale.ROOT)).personId();
    }
}
