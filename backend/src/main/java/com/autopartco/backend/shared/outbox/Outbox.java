package com.autopartco.backend.shared.outbox;

/**
 * Eventos salientes con reintento (webhooks, transportadoras, contingencia DIAN, notificaciones). El evento se escribe
 * en la misma transacción del llamador: si esta se revierte, el evento no existe. Lo entrega
 * {@link OutboxDispatcher} al {@link OutboxHandler} de su tipo, al menos una vez.
 */
public interface Outbox {

    /**
     * @param type        tipo del evento; debe existir un {@link OutboxHandler} con ese {@code type()}
     * @param aggregateId id de la entidad a la que se refiere (pedido, envío…)
     * @param payload     objeto que se guarda como JSON; sin secretos en claro
     * @return id del evento, que el handler usa para ser idempotente
     * @throws org.springframework.transaction.IllegalTransactionStateException si no hay transacción activa
     */
    java.util.UUID enqueue(String type, String aggregateId, Object payload);
}
