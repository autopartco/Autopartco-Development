package com.autopartco.backend.storesuite.dashboard;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

import com.autopartco.backend.core.billing.PlanResponse;
import com.autopartco.backend.core.billing.SubscriptionStatus;
import com.autopartco.backend.core.order.SalesSummary;

public record DashboardResponse(
        UUID storeId,
        String storeName,
        String storeStatus,
        PlanResponse plan,
        @Nullable PlanResponse selectedPlan,
        boolean setupRequired,
        boolean subscriptionExpired,
        @Nullable LocalDateTime trialEndsAt,
        @Nullable LocalDateTime paidThrough,
        @Nullable Integer maxBranches,
        @Nullable Integer maxProducts,
        @Nullable Integer maxUsers,
        List<String> capabilities,
        Usage usage,
        SalesSummary sales,
        SubscriptionStatus subscriptionStatus,
        @Nullable Long daysRemaining,
        Inventory inventory,
        /* Sucursal a la que se filtraron ventas e inventario; null = todo el almacén. */
        @Nullable UUID branchId
) {
    /** Conteos de listados: total, agotados (stock ≤ 0) y con poco stock (0 &lt; stock ≤ 3). */
    public record Inventory(
            long listings,
            long outOfStock,
            long lowStock
    ) {
    }

    public record Usage(
            long branches,
            long products,
            long users
    ) {
    }
}
