package com.autopartco.backend.storesuite.automation;

import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

/** Alerta del almacén. {@code readAt} y {@code resolvedAt} son {@code null} mientras no se lea o resuelva. */
public record AlertResponse(
        UUID id,
        String type,
        String severity,
        String title,
        String message,
        Map<String, Object> payload,
        OffsetDateTime createdAt,
        @Nullable OffsetDateTime readAt,
        @Nullable OffsetDateTime resolvedAt
) {
}
