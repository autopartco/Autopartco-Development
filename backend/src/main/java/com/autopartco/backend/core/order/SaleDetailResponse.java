package com.autopartco.backend.core.order;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

public record SaleDetailResponse(
        UUID saleId,
        UUID orderId,
        long orderNumber,
        UUID branchId,
        String branchName,
        String status,
        BigDecimal subtotal,
        BigDecimal shippingCost,
        BigDecimal total,
        LocalDateTime createdAt,
        String customerName,
        @Nullable String paymentStatus,
        @Nullable String paymentMethod,
        @Nullable Shipment shipment,
        List<Item> items,
        @Nullable DeliveryAddress deliveryAddress,
        /** Factura adjunta; {@code null} si el almacén no la ha subido. */
        @Nullable SaleInvoice invoice
) {
    public record Item(
            UUID inventoryId,
            UUID productId,
            String productName,
            @Nullable String partNumber,
            int units,
            BigDecimal unitPrice
    ) {
    }

    public record Shipment(
            UUID id,
            String carrier,
            String trackingNumber,
            String status,
            @Nullable LocalDateTime shippedAt,
            @Nullable LocalDateTime deliveredAt,
            List<Event> events
    ) {
    }

    public record Event(
            String status,
            @Nullable String notes,
            LocalDateTime occurredAt
    ) {
    }

    public record DeliveryAddress(
            String addressLine,
            @Nullable String addressComplement,
            String city,
            String department,
            String country,
            @Nullable String postalCode
    ) {
    }
}
