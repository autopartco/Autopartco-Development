package com.autopartco.backend.core.identity.web;

import java.math.BigDecimal;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

public record PersonAddressResponse(
        UUID id,
        String label,
        boolean isDefault,
        String addressLine,
        @Nullable String addressComplement,
        String city,
        String department,
        String country,
        @Nullable String postalCode,
        @Nullable BigDecimal latitude,
        @Nullable BigDecimal longitude
) {
}
