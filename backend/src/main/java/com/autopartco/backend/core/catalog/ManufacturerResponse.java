package com.autopartco.backend.core.catalog;

import java.util.UUID;

import org.jspecify.annotations.Nullable;

public record ManufacturerResponse(UUID id, String name, boolean approved, @Nullable UUID suggestedByStoreId) {
}
