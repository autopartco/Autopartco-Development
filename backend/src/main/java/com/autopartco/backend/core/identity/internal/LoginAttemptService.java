package com.autopartco.backend.core.identity.internal;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;


@Service
public class LoginAttemptService {
    /** Fallos seguidos desde una misma IP que activan el enfriamiento de esa cuenta para esa IP. */
    static final int MAX_FAILED_ATTEMPTS = 5;
    /** Duración del enfriamiento, contada desde el último fallo; nunca deja la cuenta bloqueada. */
    static final Duration COOLDOWN = Duration.ofMinutes(15);
    /** Intentos recientes revisados; la ráfaga desde otra IP no desplaza el conteo más allá de esto. */
    private static final int RECENT_WINDOW = 50;

    private final LoginAttemptRepository repository;
    private final LoginAttemptMapper loginAttemptMapper;

    public LoginAttemptService(LoginAttemptRepository repository, LoginAttemptMapper loginAttemptMapper) {
        this.repository = repository;
        this.loginAttemptMapper = loginAttemptMapper;
    }

    public List<LoginAttempt> getLastAttempts(UUID accountId, int limit) {
        Pageable pageable = PageRequest.of(
                0,
                limit,
                Sort.by("attemptedAt").descending()
        );

        return repository.findByAccountId(accountId, pageable);
    }

    /**
     * Enfriamiento temporal por cuenta + IP: {@value #MAX_FAILED_ATTEMPTS} fallos seguidos desde esta IP en los
     * últimos {@link #COOLDOWN} la frenan hasta que pase ese tiempo desde el último fallo. Otra IP no queda
     * afectada, así un atacante no puede bloquear la cuenta de la víctima.
     */
    public boolean isThrottled(UUID accountId, String ipAddress) {
        List<LoginAttempt> recent = repository.findByAccountIdAndAttemptedAtAfter(
                accountId,
                LocalDateTime.now().minus(COOLDOWN),
                PageRequest.of(0, RECENT_WINDOW, Sort.by("attemptedAt").descending()));
        int consecutiveFailures = 0;
        for (LoginAttempt attempt : recent) {
            if (!Objects.equals(ipAddress, attempt.getIpAddress())) {
                continue;
            }
            if (attempt.isSuccessful()) {
                break;
            }
            if (++consecutiveFailures >= MAX_FAILED_ATTEMPTS) {
                return true;
            }
        }
        return false;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public LoginAttempt record(Account account, boolean successful, String ipAddress) {
        return repository.save(loginAttemptMapper.toLoginAttempt(account, successful, ipAddress));
    }

    /**
     * Ingreso exitoso dentro de la transacción del llamador. Necesario cuando la cuenta se crea en esa misma
     * transacción (registro social): con {@code REQUIRES_NEW} la FK a {@code accounts} apuntaría a una fila aún
     * no confirmada y la petición fallaría con 500.
     */
    @Transactional
    public LoginAttempt recordSuccessful(Account account, String ipAddress) {
        return repository.save(loginAttemptMapper.toLoginAttempt(account, true, ipAddress));
    }

}
