package com.autopartco.backend.storesuite.store;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;

import com.autopartco.backend.core.organization.BusinessType;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;
import com.autopartco.backend.shared.error.BadRequestException;

class BusinessTypeImpactQueryTest {
    @Test
    void recommendsBothWhenTheStoreSellsPartsAndServices() {
        BusinessTypeImpact impact = BusinessTypeImpact.of(BusinessType.BOTH, BusinessType.SERVICES, 12, 3, 1);

        assertThat(impact.recommendBoth()).isTrue();
        assertThat(impact.profileIncomplete()).isFalse();
        assertThat(BusinessTypeImpact.of(BusinessType.PARTS, BusinessType.BOTH, 12, 3, 0).recommendBoth()).isFalse();
        assertThat(BusinessTypeImpact.of(BusinessType.PARTS, BusinessType.SERVICES, 12, 0, 0).recommendBoth())
                .isFalse();
    }

    @Test
    void partsWithoutPublishedProductsLeavesTheProfileIncomplete() {
        assertThat(BusinessTypeImpact.of(BusinessType.SERVICES, BusinessType.PARTS, 0, 2, 0).profileIncomplete())
                .isTrue();
        assertThat(BusinessTypeImpact.of(BusinessType.SERVICES, BusinessType.BOTH, 0, 2, 0).profileIncomplete())
                .isTrue();
        assertThat(BusinessTypeImpact.of(BusinessType.PARTS, BusinessType.SERVICES, 0, 0, 0).profileIncomplete())
                .isFalse();
    }

    @Test
    void requiresStoreUpdateAndAValidType() {
        StoreAccess storeAccess = mock(StoreAccess.class);
        JdbcClient jdbcClient = mock(JdbcClient.class);
        BusinessTypeImpactQuery query = new BusinessTypeImpactQuery(storeAccess, jdbcClient);
        UUID storeId = UUID.randomUUID();

        assertThatThrownBy(() -> query.impact(storeId, "a@b.co", "otro"))
                .isInstanceOfSatisfying(BadRequestException.class,
                        error -> assertThat(error.getCode()).isEqualTo("STORE_BUSINESS_TYPE_INVALID"));
        doThrow(new AccessDeniedException("forbidden")).when(storeAccess)
                .requirePermission("v@b.co", storeId, StorePermissionCodes.STORE_UPDATE);
        assertThatThrownBy(() -> query.impact(storeId, "v@b.co", "PARTS")).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(jdbcClient);
    }
}
