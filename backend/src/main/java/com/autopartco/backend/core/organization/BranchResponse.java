package com.autopartco.backend.core.organization;

import java.util.Map;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

public record BranchResponse(
        UUID id,
        UUID storeId,
        String name,
        String numberPhone,
        String state,
        BranchLocationResponse location,
        @Nullable String whatsapp,
        @Nullable Map<String, Object> openingHours
) {
}