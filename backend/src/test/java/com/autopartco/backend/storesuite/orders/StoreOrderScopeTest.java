package com.autopartco.backend.storesuite.orders;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.autopartco.backend.core.order.SaleQueries;
import com.autopartco.backend.core.organization.BranchScope;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.shared.error.NotFoundException;

/** S7: una venta de otra sucursal responde como inexistente; Dueño y Administrador ven todas. */
class StoreOrderScopeTest {
    private static final String EMAIL = "ventas@almacen.co";

    private final StoreAccess storeAccess = mock(StoreAccess.class);
    private final SaleQueries saleQueries = mock(SaleQueries.class);
    private final StoreOrderScope scope = new StoreOrderScope(storeAccess, saleQueries);
    private final UUID storeId = UUID.randomUUID();
    private final UUID saleId = UUID.randomUUID();
    private final UUID mine = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();

    @Test
    void storeWideDoesNotLookAtTheBranch() {
        when(storeAccess.branchScope(EMAIL, storeId)).thenReturn(BranchScope.STORE_WIDE);

        scope.requireInScope(storeId, saleId, EMAIL);

        verifyNoInteractions(saleQueries);
    }

    @Test
    void saleOfAnotherBranchOrMissingIsNotFound() {
        when(storeAccess.branchScope(EMAIL, storeId)).thenReturn(new BranchScope.Branches(Set.of(mine)));
        when(saleQueries.branchOf(storeId, saleId)).thenReturn(Optional.of(mine));
        scope.requireInScope(storeId, saleId, EMAIL);

        when(saleQueries.branchOf(storeId, saleId)).thenReturn(Optional.of(other));
        assertThatThrownBy(() -> scope.requireInScope(storeId, saleId, EMAIL)).isInstanceOf(NotFoundException.class);

        when(saleQueries.branchOf(storeId, saleId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> scope.requireInScope(storeId, saleId, EMAIL)).isInstanceOf(NotFoundException.class);
    }
}
