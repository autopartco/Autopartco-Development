package com.autopartco.backend.storesuite.stockalerts;

import java.util.UUID;

import org.jspecify.annotations.Nullable;

/** Listado con existencias en o por debajo de su stock mínimo. */
public record LowStockResponse(
        UUID productId,
        String productName,
        @Nullable String sku,
        UUID branchId,
        String branchName,
        int stock,
        int minStock
) {
}
