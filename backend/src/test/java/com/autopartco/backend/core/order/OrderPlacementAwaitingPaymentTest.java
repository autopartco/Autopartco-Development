package com.autopartco.backend.core.order;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

class OrderPlacementAwaitingPaymentTest {
    private static final UUID PERSON_ID = UUID.randomUUID();

    @Test
    void findsOwnerByIdempotencyKeyAndListsMethodsByPrefix() {
        UUID orderId = UUID.randomUUID();
        RecordingJdbcClient jdbc = new RecordingJdbcClient().onRows(statement ->
                statement.sql().equals(OrderPlacement.IDEMPOTENCY_KEY_OWNER_SQL)
                        ? List.of(RecordingJdbcClient.row(Map.of("order_id", orderId, "person_id", PERSON_ID)))
                        : List.of(RecordingJdbcClient.row(Map.of("code", "SIMULATED_CARD", "name", "Tarjeta"))));
        OrderPlacement placement = new OrderPlacement(jdbc.client());

        assertThat(placement.findByIdempotencyKey("key-1")).contains(new PaymentReferenceOwner(orderId, PERSON_ID));
        assertThat(placement.activePaymentMethods("SIMULATED_"))
                .containsExactly(new PaymentMethodOption("SIMULATED_CARD", "Tarjeta"));
        assertThat(jdbc.statements().get(0).param("idempotencyKey")).isEqualTo("key-1");
        assertThat(jdbc.statements().get(1).param("prefix")).isEqualTo("SIMULATED_");
        assertThat(jdbc.statements().get(1).sql()).contains("active = true").contains("deleted_at IS NULL");
    }
}
