package com.autopartco.backend.core.order;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.autopartco.backend.core.order.RecordingJdbcClient.Statement;

/** Consultas de lectura de {@link OrderPlacement}; la escritura del pedido se prueba contra Postgres en {@link OrderSqlTest}. */
class OrderPlacementTest {
    private static final UUID PERSON_ID = UUID.randomUUID();

    @Test
    void activePaymentMethodChecksCodeActiveAndNotDeleted() {
        RecordingJdbcClient jdbc = new RecordingJdbcClient().onScalar(statement -> Boolean.TRUE);
        OrderPlacement placement = new OrderPlacement(jdbc.client());

        assertThat(placement.isActivePaymentMethod("SIMULATED_CARD")).isTrue();
        assertThat(placement.isActivePaymentMethod(" ")).isFalse();
        assertThat(jdbc.statements()).hasSize(1);
        Statement statement = jdbc.statements().getFirst();
        assertThat(statement.sql()).contains("active = true").contains("deleted_at IS NULL");
        assertThat(statement.param("code")).isEqualTo("SIMULATED_CARD");
    }

    @Test
    void inactivePaymentMethodIsNotActive() {
        RecordingJdbcClient jdbc = new RecordingJdbcClient().onScalar(statement -> Boolean.FALSE);

        assertThat(new OrderPlacement(jdbc.client()).isActivePaymentMethod("SIMULATED_CASH")).isFalse();
    }

    @Test
    void findsOwnerOfSimulatedPaymentReference() {
        UUID orderId = UUID.randomUUID();
        RecordingJdbcClient jdbc = new RecordingJdbcClient().onRows(statement -> List.of(RecordingJdbcClient.row(
                Map.of("order_id", orderId, "person_id", PERSON_ID))));
        OrderPlacement placement = new OrderPlacement(jdbc.client());

        assertThat(placement.findByPaymentReference("ref-1")).contains(new PaymentReferenceOwner(orderId, PERSON_ID));
        Statement statement = jdbc.statements().getFirst();
        assertThat(statement.param("provider")).isEqualTo("SIMULATED");
        assertThat(statement.param("reference")).isEqualTo("ref-1");
    }

    @Test
    void unknownPaymentReferenceHasNoOwner() {
        RecordingJdbcClient jdbc = new RecordingJdbcClient();

        assertThat(new OrderPlacement(jdbc.client()).findByPaymentReference("ref-2")).isEmpty();
    }
}
