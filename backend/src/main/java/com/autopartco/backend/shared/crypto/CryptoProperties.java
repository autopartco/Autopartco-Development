package com.autopartco.backend.shared.crypto;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Claves maestras con el formato {@code <versión>:<base64 de 32 bytes>}, p. ej. {@code 2:q3...=}. {@code masterKey}
 * cierra y abre; {@code previousMasterKey} solo abre lo cerrado antes de rotar. Vacías: {@link SecretBox} falla al
 * usarse, pero el backend arranca. {@link #toString()} nunca muestra las claves.
 */
@ConfigurationProperties(prefix = "app.crypto")
public record CryptoProperties(String masterKey, String previousMasterKey) {

    @Override
    public String toString() {
        return "CryptoProperties[masterKey=" + redact(masterKey) + ", previousMasterKey=" + redact(previousMasterKey)
                + "]";
    }

    private static String redact(String value) {
        return value == null || value.isBlank() ? "<vacía>" : "<oculta>";
    }
}
