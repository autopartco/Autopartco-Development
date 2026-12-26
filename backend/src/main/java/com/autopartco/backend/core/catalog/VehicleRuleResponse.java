package com.autopartco.backend.core.catalog;

import java.util.UUID;

import org.jspecify.annotations.Nullable;

/** Regla de compatibilidad con nombres; {@code modelId}/{@code versionId} nulos = «todos». */
public record VehicleRuleResponse(
        UUID makeId,
        String makeName,
        @Nullable UUID modelId,
        @Nullable String modelName,
        @Nullable UUID versionId,
        @Nullable String versionLabel
) {
}
