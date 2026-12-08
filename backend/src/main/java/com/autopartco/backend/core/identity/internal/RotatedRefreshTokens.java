package com.autopartco.backend.core.identity.internal;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;

/**
 * Huella de los refresh tokens ya rotados, para detectar su reutilización (señal de robo). Vive en memoria: una
 * sola instancia de backend (Redis desactivado); tras un reinicio, un token rotado antes solo se rechaza como
 * inválido, sin revocar la sesión.
 */
@Component
class RotatedRefreshTokens {
    /** Ventana en la que reutilizar el token anterior se toma como carrera entre pestañas, no como robo. */
    static final Duration GRACE = Duration.ofSeconds(30);

    record Rotation(UUID sessionId, Instant rotatedAt) {
    }

    private final Cache<String, Rotation> rotations = Caffeine.newBuilder()
            .maximumSize(50_000)
            .expireAfterWrite(Duration.ofDays(31))
            .build();

    void remember(String tokenHash, UUID sessionId) {
        rotations.put(tokenHash, new Rotation(sessionId, Instant.now()));
    }

    Optional<Rotation> find(String tokenHash) {
        return Optional.ofNullable(rotations.getIfPresent(tokenHash));
    }
}
