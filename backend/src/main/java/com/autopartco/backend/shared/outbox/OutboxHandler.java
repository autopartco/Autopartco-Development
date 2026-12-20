package com.autopartco.backend.shared.outbox;

/**
 * Entrega los eventos de un tipo. Se llama fuera de transacción y puede repetirse (al menos una vez): debe ser
 * idempotente por {@link OutboxEvent#id()}. Si lanza una excepción, el evento se reintenta con espera creciente y pasa a
 * {@code DEAD} tras {@link OutboxDispatcher#MAX_ATTEMPTS} intentos. Debe tener timeouts cortos (segundos) y, para
 * dejar rastro del fallo, lanzar {@link OutboxDeliveryException} con un código sin datos personales.
 */
public interface OutboxHandler {

    String type();

    void handle(OutboxEvent event) throws Exception;
}
