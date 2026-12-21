package com.autopartco.backend.shared.outbox;

/**
 * Fallo de entrega con un código seguro de guardar ({@code HTTP_503}, {@code CARRIER_TIMEOUT}…). Es lo único que
 * {@link OutboxDispatcher} copia a {@code last_error} además de la clase: el mensaje de otras excepciones (p. ej. el
 * cuerpo de una respuesta HTTP con datos del destinatario) nunca se guarda.
 */
public class OutboxDeliveryException extends Exception {
    private final String code;

    public OutboxDeliveryException(String code) {
        super(code);
        this.code = code;
    }

    public OutboxDeliveryException(String code, Throwable cause) {
        super(code, cause);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
