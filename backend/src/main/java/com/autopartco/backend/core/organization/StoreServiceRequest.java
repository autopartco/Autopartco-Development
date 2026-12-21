package com.autopartco.backend.core.organization;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import org.jspecify.annotations.Nullable;

/**
 * Alta o reemplazo de un servicio del almacén. {@code priceFrom} en COP ({@code null} = «a cotizar»). {@code active}
 * solo se lee en el PUT (si falta conserva el valor). {@code version} es opcional en el PUT: si no coincide con la
 * actual, 409 {@code SERVICE_VERSION_CONFLICT}.
 */
public record StoreServiceRequest(
        @NotNull(message = "La categoría es obligatoria.")
        ServiceCategory category,

        @NotBlank(message = "El nombre es obligatorio.")
        @Size(max = 120, message = "El nombre no puede superar 120 caracteres.")
        @Pattern(regexp = "^[^<>]*$", message = "El nombre no puede contener HTML.")
        String name,

        @Size(max = 1000, message = "La descripción no puede superar 1000 caracteres.")
        @Pattern(regexp = "^[^<>]*$", message = "La descripción no puede contener HTML.")
        @Nullable String description,

        @DecimalMin(value = "0", message = "El precio no puede ser negativo.")
        @Digits(integer = 12, fraction = 2, message = "El precio admite hasta 2 decimales.")
        @Nullable BigDecimal priceFrom,

        @Min(value = 5, message = "La duración mínima es de 5 minutos.")
        @Max(value = 10080, message = "La duración máxima es de 10080 minutos.")
        @Nullable Integer durationMinutes,

        @Size(max = 100, message = "Demasiadas sucursales.")
        @Nullable List<@NotNull UUID> branchIds,

        @Nullable Integer sortOrder,
        @Nullable Boolean active,
        @Nullable Long version,

        /** Agenda en línea; si falta conserva el valor (alta: activa). */
        @Nullable Boolean bookingEnabled,

        /** Duración de la franja de agenda (30, 60, 90, 120, 180 o 240); si falta conserva el valor (alta: 60). */
        @Nullable Integer slotMinutes
) {
    public static final java.util.Set<Integer> SLOT_MINUTES = java.util.Set.of(30, 60, 90, 120, 180, 240);

    public StoreServiceRequest(ServiceCategory category, String name, String description, BigDecimal priceFrom,
            Integer durationMinutes, List<UUID> branchIds, Integer sortOrder, Boolean active, Long version) {
        this(category, name, description, priceFrom, durationMinutes, branchIds, sortOrder, active, version, null,
                null);
    }

    @jakarta.validation.constraints.AssertTrue(message = "La franja de agenda debe ser de 30, 60, 90, 120, 180 o 240 minutos.")
    public boolean hasValidSlotMinutes() {
        return slotMinutes == null || SLOT_MINUTES.contains(slotMinutes);
    }
}
