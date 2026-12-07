package com.autopartco.backend.storesuite.store;

import jakarta.validation.constraints.NotBlank;

/** Cuerpo de {@code PUT /stores/{storeId}/business-type}: {@code PARTS}, {@code SERVICES} o {@code BOTH}. */
public record BusinessTypeRequest(@NotBlank String businessType) {
}
