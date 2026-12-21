package com.autopartco.backend.core.pricing;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

import org.jspecify.annotations.Nullable;


public record PromotionResponse(
        UUID id,
        PromotionScope scope,
        @Nullable UUID storeId,
        String name,
        PromotionTargetType targetType,
        @Nullable UUID targetId,
        @Nullable String attributeKey,
        @Nullable String attributeValue,
        @Nullable PromotionAttributeOperator attributeOperator,
        PromotionDiscountType discountType,
        BigDecimal discountValue,
        OffsetDateTime startsAt,
        OffsetDateTime endsAt,
        boolean enabled,
        boolean currentlyActive,
        PromotionAudience audience,
        /** Categoría de servicio en {@code SERVICE_CATEGORY}; nula en los demás tipos. */
        @Nullable String targetKey
) {
}
