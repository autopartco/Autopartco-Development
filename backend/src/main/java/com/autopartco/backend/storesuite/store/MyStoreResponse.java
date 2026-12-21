package com.autopartco.backend.storesuite.store;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

import com.autopartco.backend.core.organization.StoreApplicationStatus;

/** Tienda de la persona autenticada (BL-B3). {@code subscription} queda nulo hasta que exista SA-B2. */
public record MyStoreResponse(
        UUID storeId,
        String businessName,
        @Nullable String logoUrl,
        StoreApplicationStatus applicationStatus,
        boolean isOwner,
        List<String> roleNames,
        @Nullable MyStoreSubscription subscription,
        /** S7: Dueño o Administrador, ve todas las sucursales; si no, solo las asignadas. */
        boolean storeWide
) {

    public record MyStoreSubscription(
            String status,
            String planCode,
            String planName,
            @Nullable LocalDateTime validThrough
    ) {
    }
}
