package com.autopartco.backend.storesuite.store;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import com.autopartco.backend.core.organization.BusinessType;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;
import com.autopartco.backend.core.organization.StoreProfileResponse;
import com.autopartco.backend.core.organization.StoreService;
import com.autopartco.backend.core.organization.StoreUpdateRequest;
import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.events.ListingsChanged;
import com.autopartco.backend.shared.events.StoreProfileChanged;

class ChangeBusinessTypeTest {
    private static final String EMAIL = "admin@almacen.co";

    private final StoreAccess storeAccess = mock(StoreAccess.class);
    private final StoreService storeService = mock(StoreService.class);
    private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
    private final ChangeBusinessType change = new ChangeBusinessType(storeAccess, storeService, events);
    private final UUID storeId = UUID.randomUUID();

    private void currentType(BusinessType type) {
        StoreProfileResponse profile = mock(StoreProfileResponse.class);
        when(profile.businessType()).thenReturn(type);
        when(storeService.profile(storeId)).thenReturn(profile);
    }

    @Test
    void changesTheTypeAndRefreshesProfileAndListings() {
        currentType(BusinessType.PARTS);

        change.execute(storeId, EMAIL, "services");

        ArgumentCaptor<StoreUpdateRequest> request = ArgumentCaptor.forClass(StoreUpdateRequest.class);
        verify(storeAccess).requirePermission(EMAIL, storeId, StorePermissionCodes.STORE_UPDATE);
        verify(storeService).update(eq(storeId), request.capture());
        assertThat(request.getValue().businessType()).isEqualTo(BusinessType.SERVICES);
        assertThat(request.getValue().businessName()).isNull();
        verify(events).publishEvent(new StoreProfileChanged(storeId));
        verify(events).publishEvent(ListingsChanged.ofStore(storeId));
    }

    @Test
    void sameTypeChangesNothing() {
        currentType(null);

        assertThat(change.execute(storeId, EMAIL, "PARTS")).isNull();

        verify(storeService, never()).update(any(), any());
        verifyNoInteractions(events);
    }

    @Test
    void invalidTypeIsRejected() {
        assertThatThrownBy(() -> change.execute(storeId, EMAIL, "TALLER"))
                .isInstanceOfSatisfying(BadRequestException.class,
                        error -> assertThat(error.getCode()).isEqualTo("STORE_BUSINESS_TYPE_INVALID"));
        verifyNoInteractions(storeService, events);
    }

    @Test
    void withoutStoreUpdateNothingChanges() {
        doThrow(new AccessDeniedException("forbidden")).when(storeAccess)
                .requirePermission(EMAIL, storeId, StorePermissionCodes.STORE_UPDATE);

        assertThatThrownBy(() -> change.execute(storeId, EMAIL, "BOTH")).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(storeService, events);
    }
}
