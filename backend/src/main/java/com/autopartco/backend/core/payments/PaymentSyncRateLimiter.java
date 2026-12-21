package com.autopartco.backend.core.payments;

import java.time.Clock;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.autopartco.backend.shared.web.RateLimiters;
import com.autopartco.backend.shared.web.SlidingWindowRateLimiter;

/**
 * Límite de {@code POST …/payment/sync} por usuario: {@value #MAX_REQUESTS} llamadas por ventana de un minuto. Usa
 * {@link RateLimiters} (B14): ventana deslizante con tope de claves, compartida en Redis si está configurado.
 */
@Component
public class PaymentSyncRateLimiter {
    static final int MAX_REQUESTS = 10;
    static final Duration WINDOW = Duration.ofMinutes(1);

    private final SlidingWindowRateLimiter limiter;

    @Autowired
    public PaymentSyncRateLimiter(RateLimiters rateLimiters) {
        this.limiter = rateLimiters.create("payment-sync", "PAYMENT_SYNC_RATE_LIMITED", MAX_REQUESTS, WINDOW);
    }

    PaymentSyncRateLimiter(Clock clock) {
        this(RateLimiters.inMemory(clock));
    }

    /**
     * Registra una llamada de {@code key} (p. ej. el correo de la sesión).
     *
     * @throws com.autopartco.backend.shared.error.TooManyRequestsException {@code PAYMENT_SYNC_RATE_LIMITED} si
     *         supera el límite
     */
    public void acquire(String key) {
        limiter.acquire(key);
    }
}
