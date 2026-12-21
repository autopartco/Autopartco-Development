package com.autopartco.backend.core.organization;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

/** Servicio del almacén en el portal. {@code branchIds} son las sucursales (en cualquier estado) que lo prestan. */
public record StoreServiceView(
        UUID id,
        ServiceCategory category,
        String name,
        @Nullable String description,
        @Nullable BigDecimal priceFrom,
        @Nullable Integer durationMinutes,
        boolean active,
        int sortOrder,
        List<UUID> branchIds,
        @Nullable Long version,
        @Nullable String imageUrl,
        boolean bookingEnabled,
        int slotMinutes
) {
    public StoreServiceView(UUID id, ServiceCategory category, String name, String description, BigDecimal priceFrom,
            Integer durationMinutes, boolean active, int sortOrder, List<UUID> branchIds, Long version) {
        this(id, category, name, description, priceFrom, durationMinutes, active, sortOrder, branchIds, version, null,
                true, 60);
    }
}
