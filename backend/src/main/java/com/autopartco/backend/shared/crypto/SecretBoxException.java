package com.autopartco.backend.shared.crypto;

/** Fallo al cerrar o abrir un secreto. El mensaje nunca incluye el contenido ni la clave. */
public class SecretBoxException extends RuntimeException {

    public SecretBoxException(String message) {
        super(message);
    }

    public SecretBoxException(String message, Throwable cause) {
        super(message, cause);
    }
}
