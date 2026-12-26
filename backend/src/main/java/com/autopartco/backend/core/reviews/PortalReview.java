package com.autopartco.backend.core.reviews;

import java.time.OffsetDateTime;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

/**
 * Reseña vista desde el portal del almacén. {@code author} es nombre + inicial del apellido (nunca correo).
 * {@code hidden}: la ocultó la plataforma (no cuenta en promedios ni se muestra al público); el motivo no se expone.
 * {@code productId} y {@code productName} solo vienen en las de producto.
 */
public record PortalReview(
        UUID id,
        ReviewType type,
        int rating,
        @Nullable String comment,
        Map<String, Integer> aspects,
        String author,
        OffsetDateTime createdAt,
        OffsetDateTime updatedAt,
        @Nullable ReviewReplyView reply,
        boolean hidden,
        @Nullable UUID productId,
        @Nullable String productName
) {
    public PortalReview {
        aspects = aspects == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(aspects));
    }
}
