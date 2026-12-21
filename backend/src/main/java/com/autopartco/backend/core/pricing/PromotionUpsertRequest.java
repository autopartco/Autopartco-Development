package com.autopartco.backend.core.pricing;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;


import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import org.jspecify.annotations.Nullable;

public record PromotionUpsertRequest(
        @NotBlank @Size(max = 120) String name,
        @NotNull PromotionTargetType targetType,
        @Nullable UUID targetId,
        @Size(max = 100) @Nullable String attributeKey,
        @Size(max = 255) @Nullable String attributeValue,
        @Nullable PromotionAttributeOperator attributeOperator,
        @NotNull PromotionDiscountType discountType,
        @NotNull @DecimalMin(value = "0.01") @Digits(integer = 10, fraction = 2) BigDecimal discountValue,
        @NotNull OffsetDateTime startsAt,
        @NotNull OffsetDateTime endsAt,
        @Nullable Boolean enabled,
        /** Opcional; sin valor, {@code ALL}. */
        @Nullable PromotionAudience audience,
        /** Categoría de servicio ({@code ServiceCategory}) en {@code SERVICE_CATEGORY}; nula en los demás tipos. */
        @Size(max = 30) @Nullable String targetKey
) {
    /** Sin {@code targetKey} (todos los destinos salvo {@code SERVICE_CATEGORY}). */
    public PromotionUpsertRequest(String name, PromotionTargetType targetType, UUID targetId, String attributeKey,
            String attributeValue, PromotionAttributeOperator attributeOperator, PromotionDiscountType discountType,
            BigDecimal discountValue, OffsetDateTime startsAt, OffsetDateTime endsAt, Boolean enabled,
            PromotionAudience audience) {
        this(name, targetType, targetId, attributeKey, attributeValue, attributeOperator, discountType, discountValue,
                startsAt, endsAt, enabled, audience, null);
    }

    /** Audiencia efectiva: {@code ALL} si no se envía. */
    public PromotionAudience audienceOrDefault() {
        return audience == null ? PromotionAudience.ALL : audience;
    }

    @AssertTrue(message = "La fecha de finalización debe ser posterior a la fecha de inicio.")
    public boolean hasValidDateRange() {
        return startsAt == null || endsAt == null || endsAt.isAfter(startsAt);
    }

    @AssertTrue(message = "Los descuentos porcentuales deben estar entre 0 y 100.")
    public boolean hasValidPercentage() {
        return discountType != PromotionDiscountType.PERCENTAGE
                || discountValue == null
                || (discountValue.signum() > 0 && discountValue.compareTo(new BigDecimal("100")) <= 0);
    }
}
