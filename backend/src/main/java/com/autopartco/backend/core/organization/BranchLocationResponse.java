package com.autopartco.backend.core.organization;

import java.math.BigDecimal;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

public record BranchLocationResponse(
        UUID id,
        String addressLine,
        @Nullable String addressComplement,
        String city,
        String department,
        String country,
        @Nullable String postalCode,
        @Nullable BigDecimal latitude,
        @Nullable BigDecimal longitude,
        boolean approximate
) {
}