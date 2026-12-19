package com.autopartco.backend.storesuite.services;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;
import com.autopartco.backend.core.organization.StoreServices;

class ManageStoreServicesTest {
    private static final String EMAIL = "taller@almacen.co";

    private final StoreAccess storeAccess = mock(StoreAccess.class);
    private final StoreServices storeServices = mock(StoreServices.class);
    private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
    private final ManageStoreServices manage = new ManageStoreServices(storeAccess, storeServices, events);
    private final UUID storeId = UUID.randomUUID();
    private final UUID serviceId = UUID.randomUUID();

    @Test
    void writingRequiresServiceManage() {
        manage.deactivate(storeId, serviceId, EMAIL);

        verify(storeAccess).requirePermission(EMAIL, storeId, StorePermissionCodes.SERVICE_MANAGE);
        verify(storeServices).deactivate(storeId, serviceId);
    }

    @Test
    void withoutServiceManageNothingChanges() {
        doThrow(new AccessDeniedException("forbidden")).when(storeAccess)
                .requirePermission(EMAIL, storeId, StorePermissionCodes.SERVICE_MANAGE);

        assertThatThrownBy(() -> manage.create(storeId, EMAIL, null)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> manage.update(storeId, serviceId, EMAIL, null))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> manage.deactivate(storeId, serviceId, EMAIL))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> manage.replaceImage(storeId, serviceId, EMAIL, null))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(storeServices, events);
    }

    @Test
    void readingStillRequiresStoreRead() {
        manage.list(storeId, EMAIL, true);

        verify(storeAccess).requirePermission(EMAIL, storeId, StorePermissionCodes.STORE_READ);
    }
}
