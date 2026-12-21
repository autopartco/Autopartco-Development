package com.autopartco.backend.storesuite.store;

import java.util.UUID;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.core.organization.BusinessType;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;
import com.autopartco.backend.core.organization.StoreResponse;
import com.autopartco.backend.core.organization.StoreService;
import com.autopartco.backend.core.organization.StoreUpdateRequest;
import com.autopartco.backend.shared.events.ListingsChanged;
import com.autopartco.backend.shared.events.StoreProfileChanged;

import lombok.AllArgsConstructor;

/**
 * Cambia el enfoque del almacén (repuestos, servicios o ambos). Exige {@code STORE_UPDATE}. No toca productos,
 * servicios ni citas; solo publica los eventos que refrescan el perfil y las tarjetas cuando el tipo cambia.
 */
@Service
@AllArgsConstructor
public class ChangeBusinessType {
    private final StoreAccess storeAccess;
    private final StoreService storeService;
    private final ApplicationEventPublisher events;

    /** @return el almacén actualizado, o {@code null} si ya tenía ese enfoque (no se publica nada) */
    @Transactional
    public StoreResponse execute(UUID storeId, String email, String businessType) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.STORE_UPDATE);
        BusinessType target = BusinessTypes.parse(businessType);
        if (BusinessType.orDefault(storeService.profile(storeId).businessType()) == target) {
            return null;
        }
        StoreResponse updated = storeService.update(storeId,
                new StoreUpdateRequest(null, null, null, null, null, target));
        events.publishEvent(new StoreProfileChanged(storeId));
        events.publishEvent(ListingsChanged.ofStore(storeId));
        return updated;
    }
}
