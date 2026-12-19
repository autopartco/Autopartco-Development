package com.autopartco.backend.shared.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.jackson.autoconfigure.JacksonAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceTransactionManagerAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.JdbcClientAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.JdbcTemplateAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.transaction.autoconfigure.TransactionAutoConfiguration;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.DeferredImportSelector;
import org.springframework.context.annotation.Import;
import org.springframework.core.type.AnnotationMetadata;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.modulith.events.FailedEventPublications;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * B5 sobre un PostgreSQL real: los avisos de negocio ({@code @ApplicationModuleListener}) quedan en
 * {@code event_publication} si el listener falla y se entregan una sola vez al reenviarse; los listeners con secretos
 * ({@code @TransactionalEventListener} en el pool de avisos) nunca se guardan. Usa la misma configuración de
 * {@code spring.modulith.events} que {@code application.yaml}, salvo que aquí se crea la tabla.
 */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = DurableNotificationsTest.TestApp.class, properties = {
        "spring.modulith.events.jdbc.schema-initialization.enabled=true",
        "spring.modulith.events.republish-outstanding-events-on-restart=false" })
class DurableNotificationsTest {

    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired Publisher publisher;
    @Autowired DurableListener durable;
    @Autowired SecretListener secret;
    @Autowired FailedEventPublications failed;
    @Autowired JdbcClient jdbc;

    @BeforeEach
    void reset() {
        durable.reset();
        jdbc.sql("DELETE FROM event_publication").update();
    }

    @Test
    void failedBusinessNoticeStaysPendingAndIsDeliveredOnceWhenResubmitted() {
        durable.failNext();

        publisher.publish(new OrderNotice("pedido-1"));

        await(() -> durable.attempts() == 1);
        await(() -> pending() == 1);
        assertThat(durable.delivered()).isZero();

        failed.resubmit(EventPublicationJobs.options().withMinAge(Duration.ZERO));

        await(() -> durable.delivered() == 1);
        await(() -> rows() == 0);
        assertThat(durable.attempts()).isEqualTo(2);
    }

    @Test
    void publicationsThatExhaustedTheirAttemptsAreNotResubmitted() {
        durable.failNext();
        publisher.publish(new OrderNotice("pedido-2"));
        await(() -> durable.attempts() == 1);
        await(() -> pending() == 1);
        jdbc.sql("UPDATE event_publication SET completion_attempts = :max").param("max", EventPublicationJobs.MAX_ATTEMPTS).update();

        failed.resubmit(EventPublicationJobs.options().withMinAge(Duration.ZERO));

        assertThat(pending()).isEqualTo(1);
        assertThat(durable.attempts()).isEqualTo(1);
    }

    @Test
    void secretNoticesAreNeverStored() {
        publisher.publish(new CodeNotice("123456"));

        await(() -> secret.handled() == 1);
        assertThat(jdbc.sql("SELECT count(*) FROM event_publication WHERE serialized_event LIKE '%123456%'")
                .query(Long.class).single()).isZero();
    }

    private long pending() {
        return jdbc.sql("SELECT count(*) FROM event_publication WHERE completion_date IS NULL").query(Long.class).single();
    }

    private long rows() {
        return jdbc.sql("SELECT count(*) FROM event_publication").query(Long.class).single();
    }

    private static void await(BooleanSupplier condition) {
        long deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > deadline) {
                throw new AssertionError("La condición no se cumplió en 15 s");
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new AssertionError(interrupted);
            }
        }
    }

    public record OrderNotice(String orderRef) {
    }

    public record CodeNotice(String code) {
    }

    @SpringBootConfiguration
    @ImportAutoConfiguration(classes = { DataSourceAutoConfiguration.class, DataSourceTransactionManagerAutoConfiguration.class,
            JdbcTemplateAutoConfiguration.class, JdbcClientAutoConfiguration.class, TransactionAutoConfiguration.class,
            JacksonAutoConfiguration.class })
    @Import({ ModulithJdbcImports.class, AsyncConfig.class, Publisher.class, DurableListener.class, SecretListener.class })
    static class TestApp {
    }

    /** Las autoconfiguraciones JDBC y Jackson de Modulith no son públicas: se importan por nombre, tras las demás. */
    static class ModulithJdbcImports implements DeferredImportSelector {
        @Override
        public String[] selectImports(AnnotationMetadata metadata) {
            return new String[] { "org.springframework.modulith.events.jdbc.JdbcEventPublicationAutoConfiguration",
                    "org.springframework.modulith.events.jackson.JacksonEventSerializationConfiguration",
                    "org.springframework.modulith.events.config.EventPublicationAutoConfiguration" };
        }
    }

    @Component
    static class Publisher {
        private final ApplicationEventPublisher events;

        Publisher(ApplicationEventPublisher events) {
            this.events = events;
        }

        @Transactional
        public void publish(Object event) {
            events.publishEvent(event);
        }
    }

    @Component
    static class DurableListener {
        // El bean es un proxy (@Async, @Transactional): el estado se lee por métodos, no por campos.
        private final AtomicInteger attempts = new AtomicInteger();
        private final AtomicInteger delivered = new AtomicInteger();
        private final java.util.concurrent.atomic.AtomicBoolean failNext = new java.util.concurrent.atomic.AtomicBoolean();

        public void reset() {
            attempts.set(0);
            delivered.set(0);
            failNext.set(false);
        }

        public void failNext() {
            failNext.set(true);
        }

        public int attempts() {
            return attempts.get();
        }

        public int delivered() {
            return delivered.get();
        }

        @ApplicationModuleListener
        void on(OrderNotice notice) {
            attempts.incrementAndGet();
            if (failNext.getAndSet(false)) {
                throw new NotificationFailedException("Could not notify", new IllegalStateException("smtp caído"));
            }
            delivered.incrementAndGet();
        }
    }

    @Component
    static class SecretListener {
        private final AtomicInteger handled = new AtomicInteger();

        public int handled() {
            return handled.get();
        }

        @Async(AsyncConfig.SECURITY_MAIL_EXECUTOR)
        @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
        void on(CodeNotice notice) {
            handled.incrementAndGet();
        }
    }
}
