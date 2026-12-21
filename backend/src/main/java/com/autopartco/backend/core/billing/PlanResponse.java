package com.autopartco.backend.core.billing;

import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

public record PlanResponse(
        UUID id,
        String code,
        String name,
        @Nullable String description,
        long monthlyPriceCop,
        String currency,
        List<String> features,
        boolean recommended,
        boolean enabled,
        @Nullable Integer maxBranches,
        @Nullable Integer maxProducts,
        @Nullable Integer maxUsers,
        List<String> capabilities
) {
}
