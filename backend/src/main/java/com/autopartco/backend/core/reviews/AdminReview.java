package com.autopartco.backend.core.reviews;

import java.time.OffsetDateTime;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

/**
 * Reseña vista por administración. {@code author} es nombre + inicial del apellido (nunca correo). Las de producto
 * traen {@code productId} y {@code productName}; todas, el almacén. {@code hiddenAt} y {@code hiddenReason} solo si
 * está oculta.
 */
public record AdminReview(
        UUID id,
        ReviewType type,
        int rating,
        @Nullable String comment,
        String author,
        OffsetDateTime createdAt,
        @Nullable ReviewReplyView reply,
        UUID storeId,
        String storeName,
        @Nullable UUID productId,
        @Nullable String productName,
        boolean hidden,
        @Nullable OffsetDateTime hiddenAt,
        @Nullable String hiddenReason
) {
}
