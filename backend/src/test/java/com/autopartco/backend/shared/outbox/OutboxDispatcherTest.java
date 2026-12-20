package com.autopartco.backend.shared.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.support.CoreSchema;

import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

@Testcontainers(disabledWithoutDocker = true)
class OutboxDispatcherTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static DataSource dataSource;
    static JdbcClient jdbc;
    static AnnotationConfigApplicationContext context;
    static Outbox outbox;
    static TransactionTemplate tx;

    MutableClock clock;

    @BeforeAll
    static void prepare() {
        dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        CoreSchema.load(dataSource);
        jdbc = JdbcClient.create(dataSource);
        context = new AnnotationConfigApplicationContext(Beans.class);
        outbox = context.getBean(Outbox.class);
        tx = new TransactionTemplate(context.getBean(PlatformTransactionManager.class));
    }

    @AfterAll
    static void close() {
        context.close();
    }

    @BeforeEach
    void clean() {
        jdbc.sql("DELETE FROM outbox_events").update();
        clock = new MutableClock(Instant.parse("2026-12-20T15:00:00Z"));
    }

    @Test
    void enqueueNeedsTheCallersTransactionAndRollsBackWithIt() {
        assertThatThrownBy(() -> outbox.enqueue("order.paid", "o-1", Map.of("total", 1000)))
                .isInstanceOf(IllegalTransactionStateException.class);

        assertThatThrownBy(() -> tx.executeWithoutResult(status -> {
            outbox.enqueue("order.paid", "o-1", Map.of("total", 1000));
            throw new IllegalStateException("falla el caso de uso");
        })).hasMessage("falla el caso de uso");
        assertThat(count("PENDING")).isZero();

        UUID id = tx.execute(status -> outbox.enqueue("order.paid", "o-1", Map.of("total", 1000)));
        assertThat(jdbc.sql("SELECT payload->>'total' FROM outbox_events WHERE id = :id").param("id", id)
                .query(String.class).single()).isEqualTo("1000");
    }

    @Test
    void deliversDueEventsAndMarksThemDone() {
        UUID id = enqueue("order.paid", "o-2");
        List<OutboxEvent> received = new ArrayList<>();
        dispatcher(handler("order.paid", received::add)).dispatch();

        assertThat(received).singleElement().satisfies(event -> {
            assertThat(event.id()).isEqualTo(id);
            assertThat(event.aggregateId()).isEqualTo("o-2");
            assertThat(event.payload()).contains("\"total\"");
            assertThat(event.attempts()).isZero();
        });
        assertThat(status(id)).isEqualTo("DONE");

        received.clear();
        dispatcher(handler("order.paid", received::add)).dispatch();
        assertThat(received).isEmpty();
    }

    @Test
    void aFailingHandlerRetriesWithGrowingBackoffAndEndsDead() {
        UUID id = enqueue("carrier.track", "s-1");
        OutboxDispatcher dispatcher = dispatcher(handler("carrier.track", event -> {
            throw new IllegalStateException("transportadora caída");
        }));

        dispatcher.dispatch();
        assertThat(row(id)).containsEntry("attempts", 1).containsEntry("status", "PENDING");
        assertThat(nextAttempt(id)).isEqualTo(clock.instant().plusSeconds(30));
        assertThat((String) row(id).get("last_error"))
                .isEqualTo("java.lang.IllegalStateException")
                .doesNotContain("transportadora caída");

        dispatcher.dispatch();
        assertThat(row(id)).containsEntry("attempts", 1);

        for (int attempt = 2; attempt <= OutboxDispatcher.MAX_ATTEMPTS; attempt++) {
            clock.advance(Duration.ofHours(2));
            dispatcher.dispatch();
            assertThat(row(id)).containsEntry("attempts", attempt);
        }
        assertThat(status(id)).isEqualTo("DEAD");

        clock.advance(Duration.ofHours(2));
        dispatcher.dispatch();
        assertThat(row(id)).containsEntry("attempts", OutboxDispatcher.MAX_ATTEMPTS);
    }

    @Test
    void backoffDoublesUpToOneHour() {
        assertThat(OutboxDispatcher.backoff(1)).isEqualTo(Duration.ofSeconds(30));
        assertThat(OutboxDispatcher.backoff(2)).isEqualTo(Duration.ofMinutes(1));
        assertThat(OutboxDispatcher.backoff(4)).isEqualTo(Duration.ofMinutes(4));
        assertThat(OutboxDispatcher.backoff(9)).isEqualTo(Duration.ofHours(1));
    }

    @Test
    void anEventWithoutHandlerIsRetriedNotLost() {
        UUID id = enqueue("erp.webhook", "x-1");
        dispatcher().dispatch();

        assertThat(row(id)).containsEntry("attempts", 1).containsEntry("status", "PENDING");
        assertThat((String) row(id).get("last_error")).isEqualTo("java.lang.IllegalStateException");
    }

    @Test
    void oneFailureDoesNotBlockTheRestOfTheBatch() {
        UUID broken = enqueue("a", "1");
        UUID fine = enqueue("b", "2");
        dispatcher(handler("a", event -> {
            throw new RuntimeException("x");
        }), handler("b", event -> {
        })).dispatch();

        assertThat(status(broken)).isEqualTo("PENDING");
        assertThat(status(fine)).isEqualTo("DONE");
    }

    @Test
    void onlyTheSafeCodeOfADeliveryExceptionIsStored() {
        UUID id = enqueue("carrier.label", "s-9");
        dispatcher(handler("carrier.label", event -> {
            throw new OutboxDeliveryException("HTTP_503", new RuntimeException("{\"destinatario\":\"Ana Pérez\"}"));
        })).dispatch();

        assertThat((String) row(id).get("last_error"))
                .isEqualTo(OutboxDeliveryException.class.getName() + ": HTTP_503");
        assertThat(OutboxDispatcher.describe(new OutboxDeliveryException("A\u0000B"))).doesNotContain("\u0000");
    }

    @Test
    void anErrorInAHandlerCountsAsAFailedAttemptAndTheBatchGoesOn() {
        UUID broken = enqueue("a", "1");
        UUID fine = enqueue("b", "2");
        dispatcher(handler("a", event -> {
            throw new AssertionError("bug del handler");
        }), handler("b", event -> {
        })).dispatch();

        assertThat(row(broken)).containsEntry("attempts", 1).containsEntry("status", "PENDING");
        assertThat(status(fine)).isEqualTo("DONE");
    }

    @Test
    void aClaimedBatchIsNotHandedToAnotherDispatcherUntilTheLeaseExpires() {
        UUID id = enqueue("a", "1");
        OutboxDispatcher first = dispatcher();
        OutboxDispatcher second = dispatcher();

        assertThat(first.claim(clock.instant())).extracting(OutboxEvent::id).containsExactly(id);
        assertThat(second.claim(clock.instant())).isEmpty();
        assertThat(second.claim(clock.instant().plus(OutboxDispatcher.LEASE).plusSeconds(1)))
                .extracting(OutboxEvent::id).containsExactly(id);
    }

    @Test
    void aSlowBatchStopsAtTheBudgetAndLeavesTheRestReserved() {
        UUID slow = enqueue("slow", "1");
        UUID later = enqueue("slow", "2");
        List<UUID> delivered = new ArrayList<>();
        dispatcher(handler("slow", event -> {
            delivered.add(event.id());
            clock.advance(OutboxDispatcher.BUDGET.plusSeconds(1));
        })).dispatch();

        assertThat(delivered).containsExactly(slow);
        assertThat(status(later)).isEqualTo("PENDING");
        assertThat(nextAttempt(later)).isAfter(clock.instant().minus(OutboxDispatcher.BUDGET));
    }

    @Test
    void purgeDeletesOldDoneEventsAndKeepsDeadOnes() {
        UUID done = enqueue("a", "1");
        UUID dead = enqueue("a", "2");
        jdbc.sql("UPDATE outbox_events SET status = 'DONE', processed_at = now() - interval '8 days' WHERE id = :id")
                .param("id", done).update();
        jdbc.sql("UPDATE outbox_events SET status = 'DEAD' WHERE id = :id").param("id", dead).update();

        new OutboxDispatcher(jdbc, List.of()).purge();

        assertThat(count("DONE")).isZero();
        assertThat(count("DEAD")).isOne();
    }

    @Test
    void twoHandlersForOneTypeAreRejected() {
        assertThatThrownBy(() -> dispatcher(handler("a", e -> {
        }), handler("a", e -> {
        }))).hasMessageContaining("Dos OutboxHandler");
    }

    private OutboxDispatcher dispatcher(OutboxHandler... handlers) {
        return new OutboxDispatcher(jdbc, List.of(handlers), clock);
    }

    private UUID enqueue(String type, String aggregateId) {
        UUID id = tx.execute(status -> outbox.enqueue(type, aggregateId, Map.of("total", 1000)));
        jdbc.sql("UPDATE outbox_events SET next_attempt_at = :at WHERE id = :id")
                .param("at", java.sql.Timestamp.from(clock.instant().minusSeconds(1))).param("id", id).update();
        return id;
    }

    private interface Body {
        void accept(OutboxEvent event) throws Exception;
    }

    private static OutboxHandler handler(String type, Body body) {
        return new OutboxHandler() {
            @Override
            public String type() {
                return type;
            }

            @Override
            public void handle(OutboxEvent event) throws Exception {
                body.accept(event);
            }
        };
    }

    private static Map<String, Object> row(UUID id) {
        return jdbc.sql("SELECT attempts, status, last_error FROM outbox_events WHERE id = :id").param("id", id)
                .query().singleRow();
    }

    private static String status(UUID id) {
        return (String) row(id).get("status");
    }

    private static Instant nextAttempt(UUID id) {
        return jdbc.sql("SELECT next_attempt_at FROM outbox_events WHERE id = :id").param("id", id)
                .query(java.sql.Timestamp.class).single().toInstant();
    }

    private static int count(String status) {
        return jdbc.sql("SELECT count(*) FROM outbox_events WHERE status = :s").param("s", status)
                .query(Integer.class).single();
    }

    @Configuration
    @EnableTransactionManagement
    static class Beans {
        @Bean
        DataSource dataSource() {
            return OutboxDispatcherTest.dataSource;
        }

        @Bean
        PlatformTransactionManager transactionManager(DataSource dataSource) {
            return new DataSourceTransactionManager(dataSource);
        }

        @Bean
        JdbcOutbox outbox(DataSource dataSource) {
            ObjectMapper json = JsonMapper.builder().build();
            return new JdbcOutbox(JdbcClient.create(dataSource), json);
        }
    }

    static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }
    }
}
