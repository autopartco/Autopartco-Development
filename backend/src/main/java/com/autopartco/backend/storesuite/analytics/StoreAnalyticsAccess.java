package com.autopartco.backend.storesuite.analytics;

import java.util.UUID;

import org.springframework.stereotype.Component;

import com.autopartco.backend.core.billing.PlanEntitlements;
import com.autopartco.backend.core.organization.BranchScope;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;

import lombok.AllArgsConstructor;

/**
 * Chequeo común de la analítica del almacén: primero {@code ANALYTICS_READ} (quien no es del almacén no conoce su
 * plan) y después la capacidad {@value #CAPABILITY} del plan.
 */
@Component
@AllArgsConstructor
class StoreAnalyticsAccess {
    static final String CAPABILITY = "ADVANCED_REPORTS";

    private final StoreAccess storeAccess;
    private final PlanEntitlements planEntitlements;

    void require(UUID storeId, String email) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.ANALYTICS_READ);
        planEntitlements.requireCapability(storeId, CAPABILITY);
    }

    /** {@link #require} y la sucursal del reporte según el alcance de la cuenta (S7, {@link BranchScope#single}). */
    UUID branch(UUID storeId, String email, UUID branchId) {
        require(storeId, email);
        return storeAccess.branchScope(email, storeId).single(branchId);
    }

    /** {@link #require} y que el reporte sea de todo el almacén: solo Dueño o Administrador (S7). */
    void requireStoreWide(UUID storeId, String email) {
        require(storeId, email);
        storeAccess.branchScope(email, storeId).requireStoreWide();
    }
}
