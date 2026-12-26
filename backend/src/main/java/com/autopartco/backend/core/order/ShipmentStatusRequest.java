package com.autopartco.backend.core.order;

import org.jspecify.annotations.Nullable;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ShipmentStatusRequest(
        @NotBlank
        @Pattern(regexp = "DISPATCHED|IN_TRANSIT|OUT_FOR_DELIVERY|DELIVERED")
        String status,
        @Size(max = 255) @Nullable String notes
) {
}
