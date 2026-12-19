package com.autopartco.backend.shared.config;

/**
 * Un aviso de negocio no se pudo entregar: la publicación queda pendiente y se reenvía (ver {@link EventPublicationJobs}).
 * Sin causa a propósito: el mensaje del transporte de correo puede incluir destinatarios o enlaces, y este error se
 * registra en el log.
 */
public class NotificationFailedException extends RuntimeException {
    public NotificationFailedException(String what, RuntimeException failure) {
        super(what + " (" + failure.getClass().getSimpleName() + ")", null, false, false);
    }
}
