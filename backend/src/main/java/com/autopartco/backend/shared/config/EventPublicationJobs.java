package com.autopartco.backend.shared.config;

import java.time.Duration;
import java.time.Instant;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.modulith.events.FailedEventPublications;
import org.springframework.modulith.events.ResubmissionOptions;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

/**
 * Reenvía los avisos de negocio que fallaron (B5): el listener lanzó un error (p. ej. el SMTP no respondía) o el monitor
 * de {@code spring.modulith.events.staleness} los marcó como colgados (cola llena, proceso caído a mitad). Solo toma
 * publicaciones {@code FAILED}: nunca lo que sigue en la cola o enviándose. Al arrancar se reenvían las pendientes
 * ({@code republish-outstanding-events-on-restart}).
 * <ul>
 *   <li>Como mucho {@value #MAX_ATTEMPTS} intentos por aviso y {@value #MAX_IN_FLIGHT} reenvíos a la vez.</li>
 *   <li>Las que agotan los intentos o llevan más de {@code GIVE_UP_AFTER} pendientes se borran con un aviso en el log:
 *   algunos eventos llevan datos personales (correo, motivo de cancelación) y no se guardan indefinidamente.</li>
 * </ul>
 * La entrega es «al menos una vez»: un reinicio justo después de enviar puede duplicar un correo. El aviso in-app no se
 * duplica: se escribe en la misma transacción del listener y se revierte si el correo falla.
 */
@Component
@RequiredArgsConstructor
@Slf4j
class EventPublicationJobs {
    static final Duration RETRY_AFTER = Duration.ofMinutes(5);
    static final Duration GIVE_UP_AFTER = Duration.ofDays(3);
    static final int MAX_ATTEMPTS = 5;
    static final int MAX_IN_FLIGHT = 20;

    private final FailedEventPublications failed;
    private final JdbcClient jdbc;

    @SchedulerLock(name = "EventPublicationJobs.resubmit", lockAtMostFor = "PT4M", lockAtLeastFor = "PT30S")
    @Scheduled(cron = "0 */5 * * * *", zone = "America/Bogota")
    void resubmit() {
        failed.resubmit(options());
        int dropped = jdbc.sql("""
                DELETE FROM event_publication
                WHERE completion_date IS NULL AND (completion_attempts >= :max OR publication_date < :limit)""")
                .param("max", MAX_ATTEMPTS)
                .param("limit", java.sql.Timestamp.from(Instant.now().minus(GIVE_UP_AFTER)))
                .update();
        if (dropped > 0) {
            log.warn("{} event publications dropped after {} attempts or {} days", dropped, MAX_ATTEMPTS, GIVE_UP_AFTER.toDays());
        }
    }

    static ResubmissionOptions options() {
        return ResubmissionOptions.defaults()
                .withMinAge(RETRY_AFTER)
                .withMaxInFlight(MAX_IN_FLIGHT)
                .withFilter(publication -> publication.getCompletionAttempts() < MAX_ATTEMPTS);
    }
}
