package com.autopartco.backend.core.organization;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.core.identity.AccountLookup;
import com.autopartco.backend.core.identity.AccountRef;
import com.autopartco.backend.core.organization.internal.CollaboratorRepository;
import com.autopartco.backend.core.organization.internal.StoreApplicationRepository;
import com.autopartco.backend.core.organization.internal.StoreRole;

import lombok.AllArgsConstructor;

/**
 * Permisos de una cuenta sobre un almacén. La usan los casos de uso de los productos antes de invocar
 * {@code core}. Deniega si el almacén tiene solicitud y esta no está {@code ACTIVE}. Cada comprobación cuesta dos
 * consultas: la cuenta (persona, estado y tipo en un SELECT) y el permiso junto con el estado de la solicitud.
 */
@Service
@AllArgsConstructor
public class StoreAccess {
    private static final String OWNER_ROLE = "OWNER";

    private final AccountLookup accountLookup;
    private final CollaboratorRepository collaboratorRepository;
    private final StoreApplicationRepository applicationRepository;

    @Transactional(readOnly = true)
    public List<String> permissionsFor(String email, UUID storeId) {
        var account = findAccount(email);
        return collaboratorRepository.findPermissionCodesInAccessibleStore(account.personId(), storeId);
    }

    @Transactional(readOnly = true)
    public void requirePermission(String email, UUID storeId, String permissionCode) {
        var account = findAccount(email);
        if (!collaboratorRepository.hasPermissionInAccessibleStore(account.personId(), storeId, permissionCode)) {
            throw new AccessDeniedException("Store permission denied: " + permissionCode);
        }
    }

    /** Como {@link #requirePermission}, pero sin lanzar: {@code false} si no tiene el permiso. */
    @Transactional(readOnly = true)
    public boolean hasPermission(String email, UUID storeId, String permissionCode) {
        var account = findAccount(email);
        return collaboratorRepository.hasPermissionInAccessibleStore(account.personId(), storeId, permissionCode);
    }

    /**
     * Sucursales del almacén asignadas a la cuenta como colaboradora activa ({@code branches_collaborators}). Vacío si
     * no tiene ninguna o si la solicitud del almacén no está activa.
     */
    @Transactional(readOnly = true)
    public List<UUID> assignedBranches(String email, UUID storeId) {
        var account = findAccount(email);
        if (!applicationAllowsAccess(storeId)) {
            return List.of();
        }
        return collaboratorRepository.findAssignedBranchIds(account.personId(), storeId);
    }

    /**
     * Alcance por sucursal de la cuenta (S7): Dueño o Administrador → todo el almacén; si no, sus sucursales asignadas
     * (puede ser vacío). Si la solicitud del almacén no está activa, vacío.
     */
    @Transactional(readOnly = true)
    public BranchScope branchScope(String email, UUID storeId) {
        var account = findAccount(email);
        if (collaboratorRepository.isStoreWideInAccessibleStore(account.personId(), storeId)) {
            return BranchScope.STORE_WIDE;
        }
        if (!applicationAllowsAccess(storeId)) {
            return new BranchScope.Branches(java.util.Set.of());
        }
        return new BranchScope.Branches(java.util.Set.copyOf(
                collaboratorRepository.findAssignedBranchIds(account.personId(), storeId)));
    }

    /** Tiendas donde la persona es colaborador activo. Solo deriva de {@code email}; no acepta más filtros. */
    @Transactional(readOnly = true)
    public List<MyStoreMembership> storesOf(String email) {
        var account = findAccount(email);
        var memberships = collaboratorRepository.findActiveMembershipsByPersonId(account.personId());
        if (memberships.isEmpty()) {
            return List.of();
        }
        List<UUID> storeIds = memberships.stream().map(membership -> membership.getStore().getId()).toList();
        Map<UUID, StoreApplicationStatus> statuses = new HashMap<>();
        for (Object[] row : applicationRepository.findStatusesByStoreIds(storeIds)) {
            statuses.put((UUID) row[0], (StoreApplicationStatus) row[1]);
        }
        return memberships.stream()
                .map(membership -> {
                    UUID storeId = membership.getStore().getId();
                    List<StoreRole> roles = membership.getRoles().stream().toList();
                    return new MyStoreMembership(
                            storeId,
                            membership.getStore().getBusinessName(),
                            statuses.getOrDefault(storeId, StoreApplicationStatus.ACTIVE),
                            roles.stream().anyMatch(role -> OWNER_ROLE.equals(role.getCode())),
                            roles.stream().map(StoreRole::getName).sorted().toList(),
                            roles.stream().anyMatch(role -> OWNER_ROLE.equals(role.getCode())
                                    || StaffRoles.ADMIN.equals(role.getCode()))
                    );
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public void requireOwner(String email, UUID storeId) {
        var account = findAccount(email);
        if (!collaboratorRepository.isOwnerInAccessibleStore(account.personId(), storeId)) {
            throw new AccessDeniedException("Store owner required.");
        }
    }

    /** {@code true} si la persona es o fue colaborador del almacén (en cualquier estado). */
    @Transactional(readOnly = true)
    public boolean isMember(UUID personId, UUID storeId) {
        return collaboratorRepository.existsInStore(personId, storeId);
    }

    /** Indica si la persona es OWNER activo del almacén, sin lanzar excepción. */
    @Transactional(readOnly = true)
    public boolean isOwner(String email, UUID storeId) {
        var account = findAccount(email);
        return collaboratorRepository.isOwnerInAccessibleStore(account.personId(), storeId);
    }

    private boolean applicationAllowsAccess(UUID storeId) {
        return !applicationRepository.existsForStore(storeId)
                || applicationRepository.isActive(storeId);
    }

    private AccountRef findAccount(String email) {
        return accountLookup.findByEmail(email.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new AccessDeniedException("Authenticated account was not found."));
    }
}
