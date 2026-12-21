package com.autopartco.backend.core.order;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

/** Pedido desde el punto de vista del comprador (contrato §2.3 del plan de checkout). */
public record BuyerOrderResponse(
        UUID orderId,
        long orderNumber,
        String status,
        LocalDateTime createdAt,
        String currency,
        BigDecimal subtotal,
        BigDecimal shippingTotal,
        BigDecimal total,
        @Nullable Payment payment,
        @Nullable DeliveryAddress deliveryAddress,
        List<Sale> sales
) {
    public record Payment(
            String status,
            String method,
            String methodName,
            String reference,
            BigDecimal amount,
            @Nullable LocalDateTime paidAt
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

    public record Sale(
            UUID saleId,
            UUID storeId,
            String storeName,
            UUID branchId,
            String branchName,
            String status,
            BigDecimal subtotal,
            BigDecimal shippingCost,
            BigDecimal total,
            List<Item> items,
            @Nullable Shipment shipment,
            /** Factura del almacén para esta venta; {@code null} si no la ha adjuntado. */
            @Nullable SaleInvoice invoice
    ) {
    }

    /** Envío de una venta; {@code null} si no tiene (siempre {@code null} en el recibo del checkout). */
    public record Shipment(
            String carrier,
            String trackingNumber,
            String status,
            @Nullable LocalDateTime shippedAt,
            @Nullable LocalDateTime deliveredAt,
            List<Event> events
    ) {
        public record Event(String status, @Nullable String notes, LocalDateTime occurredAt) {
        }
    }

    public record Item(
            UUID productId,
            String name,
            @Nullable String partNumber,
            int quantity,
            BigDecimal unitPrice,
            BigDecimal lineTotal,
            /** Miniatura de la imagen principal del producto; {@code null} si no tiene. */
            @Nullable String imageUrl
    ) {
    }
}
