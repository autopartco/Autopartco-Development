package com.autopartco.backend.shared.outbox;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import lombok.extern.slf4j.Slf4j;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

/**
 * Entrega los eventos {@code PENDING} vencidos, en orden de {@code next_attempt_at}, de a {@value #BATCH}. ShedLock
 * evita dos despachadores a la vez; además cada lote se reserva ({@code next_attempt_at = ahora + LEASE}, con
 * {@code FOR UPDATE SKIP LOCKED}), así que si un lote lento supera el candado la otra instancia no toma los mismos
 * eventos. El lote se corta tras {@code BUDGET}: lo reservado y no entregado vuelve al vencer la reserva. Los handlers
 * deben tener timeouts muy por debajo de {@code LEASE}. Cada handler se llama fuera de transacción; el resultado se
 * guarda después:
 * <ul>
 *   <li>bien: {@code DONE} con {@code processed_at};</li>
 *   <li>error o sin handler: {@code attempts + 1} y nuevo intento tras {@link #backoff(int)}; al llegar a
 *   {@value #MAX_ATTEMPTS}, {@code DEAD} (queda para revisión manual).</li>
 * </ul>
 * Los {@code DONE} se borran a los {@code KEEP_DONE}; los {@code DEAD} se conservan.
 */
@Component
@Slf4j
public class OutboxDispatcher {
    public static final int MAX_ATTEMPTS = 10;
    static final int BATCH = 50;
    static final Duration FIRST_RETRY = Duration.ofSeconds(30);
    static final Duration MAX_RETRY = Duration.ofHours(1);
    static final Duration KEEP_DONE = Duration.ofDays(7);
    static final Duration LEASE = Duration.ofMinutes(5);
    static final Duration BUDGET = Duration.ofMinutes(2);
    private static final int MAX_ERROR = 500;

    private final JdbcClient jdbc;
    private final Map<String, OutboxHandler> handlers;
    private final Clock clock;

    @Autowired
    public OutboxDispatcher(JdbcClient jdbc, List<OutboxHandler> handlers) {
        this(jdbc, handlers, Clock.systemUTC());
    }

    OutboxDispatcher(JdbcClient jdbc, List<OutboxHandler> handlers, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
        Map<String, OutboxHandler> byType = new HashMap<>();
        for (OutboxHandler handler : handlers) {
            if (byType.put(handler.type(), handler) != null) {
                throw new IllegalStateException("Dos OutboxHandler para el tipo " + handler.type());
            }
        }
        this.handlers = Map.copyOf(byType);
    }

    @SchedulerLock(name = "OutboxDispatcher.dispatch", lockAtMostFor = "PT5M", lockAtLeastFor = "PT2S")
    @Scheduled(fixedDelay = 10_000, initialDelay = 30_000)
    public void dispatch() {
        Instant start = clock.instant();
        for (OutboxEvent event : claim(start)) {
            if (Duration.between(start, clock.instant()).compareTo(BUDGET) > 0) {
                break;
            }
            try {
                deliver(event);
            } catch (VirtualMachineError e) {
                throw e;
            } catch (Throwable e) {
                // Ni siquiera se pudo guardar el resultado: el evento vuelve al vencer la reserva y el lote sigue.
                log.error("Outbox event {} ({}) could not be recorded: {}", event.id(), event.type(),
                        e.getClass().getSimpleName());
            }
        }
    }

    /** Reserva hasta {@value #BATCH} eventos vencidos y los devuelve en orden de entrega. */
    List<OutboxEvent> claim(Instant now) {
        return jdbc.sql("""
                UPDATE outbox_events o SET next_attempt_at = :leaseUntil
                FROM (SELECT id FROM outbox_events
                      WHERE status = 'PENDING' AND next_attempt_at <= :now
                      ORDER BY next_attempt_at, id
                      LIMIT :limit
                      FOR UPDATE SKIP LOCKED) due
                WHERE o.id = due.id
                RETURNING o.id, o.type, o.aggregate_id, o.payload::text AS payload, o.attempts, o.created_at""")
                .param("now", Timestamp.from(now))
                .param("leaseUntil", Timestamp.from(now.plus(LEASE)))
                .param("limit", BATCH)
                .query((rs, row) -> new OutboxEvent(
                        rs.getObject("id", UUID.class),
                        rs.getString("type"),
                        rs.getString("aggregate_id"),
                        rs.getString("payload"),
                        rs.getInt("attempts"),
                        rs.getTimestamp("created_at").toInstant()))
                .list()
                .stream()
                .sorted(java.util.Comparator.comparing(OutboxEvent::createdAt).thenComparing(OutboxEvent::id))
                .toList();
    }

    @SchedulerLock(name = "OutboxDispatcher.purge", lockAtMostFor = "PT10M", lockAtLeastFor = "PT1M")
    @Scheduled(cron = "0 20 3 * * *", zone = "America/Bogota")
    public void purge() {
        int deleted = jdbc.sql("DELETE FROM outbox_events WHERE status = 'DONE' AND processed_at < :limit")
                .param("limit", Timestamp.from(clock.instant().minus(KEEP_DONE)))
                .update();
        if (deleted > 0) {
            log.info("{} outbox events purged", deleted);
        }
    }

    private void deliver(OutboxEvent event) {
        OutboxHandler handler = handlers.get(event.type());
        try {
            if (handler == null) {
                throw new IllegalStateException("Sin OutboxHandler para el tipo " + event.type());
            }
            handler.handle(event);
        } catch (VirtualMachineError e) {
            fail(event, e);
            throw e;
        } catch (Throwable e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            fail(event, e);
            return;
        }
        jdbc.sql("""
                UPDATE outbox_events SET status = 'DONE', processed_at = :now, last_error = NULL
                WHERE id = :id AND status = 'PENDING'""")
                .param("now", Timestamp.from(clock.instant()))
                .param("id", event.id())
                .update();
    }

    private void fail(OutboxEvent event, Throwable e) {
        int attempts = event.attempts() + 1;
        boolean dead = attempts >= MAX_ATTEMPTS;
        Instant now = clock.instant();
        jdbc.sql("""
                UPDATE outbox_events
                SET attempts = :attempts, status = :status, next_attempt_at = :next, last_error = :error
                WHERE id = :id AND status = 'PENDING'""")
                .param("attempts", attempts)
                .param("status", dead ? "DEAD" : "PENDING")
                .param("next", Timestamp.from(dead ? now : now.plus(backoff(attempts))))
                .param("error", describe(e))
                .param("id", event.id())
                .update();
        if (dead) {
            log.error("Outbox event {} ({}) is DEAD after {} attempts", event.id(), event.type(), attempts);
        } else {
            log.warn("Outbox event {} ({}) failed, attempt {}: {}", event.id(), event.type(), attempts,
                    e.getClass().getSimpleName());
        }
    }

    /** Espera tras el intento fallido {@code attempts} (1, 2…): 30 s, 1 min, 2 min… hasta 1 h. */
    static Duration backoff(int attempts) {
        int exponent = Math.min(Math.max(attempts - 1, 0), 20);
        Duration wait = FIRST_RETRY.multipliedBy(1L << exponent);
        return wait.compareTo(MAX_RETRY) > 0 ? MAX_RETRY : wait;
    }

    /**
     * Solo la clase y, si es {@link OutboxDeliveryException}, su código: el mensaje de otras excepciones puede traer
     * datos personales o tokens (p. ej. el cuerpo de una respuesta HTTP) y los eventos {@code DEAD} no se purgan.
     */
    static String describe(Throwable e) {
        String text = e instanceof OutboxDeliveryException delivery && delivery.code() != null
                ? e.getClass().getName() + ": " + delivery.code()
                : e.getClass().getName();
        text = text.replace('\u0000', ' ');
        return text.length() > MAX_ERROR ? text.substring(0, MAX_ERROR) : text;
    }
}
