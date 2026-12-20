package com.autopartco.backend.storesuite.orders;

import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.core.order.SaleQueries;
import com.autopartco.backend.core.organization.BranchScope;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.shared.error.NotFoundException;

import lombok.AllArgsConstructor;

/**
 * Alcance por sucursal de las acciones sobre una venta (S7): Dueño y Administrador, cualquiera del almacén; el resto,
 * solo las de sus sucursales. Una venta fuera del alcance responde como inexistente ({@code SELLER_ORDER_NOT_FOUND}).
 * Llamar después de comprobar el permiso.
 */
@Service
@AllArgsConstructor
public class StoreOrderScope {
    private final StoreAccess storeAccess;
    private final SaleQueries saleQueries;

    @Transactional(readOnly = true)
    public void requireInScope(UUID storeId, UUID saleId, String email) {
        BranchScope scope = storeAccess.branchScope(email, storeId);
        if (scope.storeWide()) {
            return;
        }
        UUID branchId = saleQueries.branchOf(storeId, saleId).orElse(null);
        if (!scope.allows(branchId)) {
            throw new NotFoundException("SELLER_ORDER_NOT_FOUND", "No se encontró el pedido.");
        }
    }
}
