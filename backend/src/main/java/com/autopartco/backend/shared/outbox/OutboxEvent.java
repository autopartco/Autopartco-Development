package com.autopartco.backend.shared.outbox;

import java.time.Instant;
import java.util.UUID;

/**
 * Evento pendiente tal como lo recibe el handler.
 *
 * @param payload  JSON guardado por {@link Outbox#enqueue}
 * @param attempts intentos fallidos previos (0 en el primero)
 */
public record OutboxEvent(UUID id, String type, String aggregateId, String payload, int attempts, Instant createdAt) {
}
