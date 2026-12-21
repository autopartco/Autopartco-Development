package com.autopartco.backend.shared.crypto;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Claves maestras con el formato {@code <versión>:<base64 de 32 bytes>}, p. ej. {@code 2:q3...=}. {@code masterKey}
 * cierra y abre; {@code previousMasterKey} solo abre lo cerrado antes de rotar. Vacías: {@link SecretBox} falla al
 * usarse, pero el backend arranca.
 */
@ConfigurationProperties(prefix = "app.crypto")
public record CryptoProperties(String masterKey, String previousMasterKey) {
}
