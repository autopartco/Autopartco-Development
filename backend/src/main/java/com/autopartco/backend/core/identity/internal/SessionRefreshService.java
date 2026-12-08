package com.autopartco.backend.core.identity.internal;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.core.identity.LoginResponse;
import com.autopartco.backend.shared.error.UnauthorizedException;
import com.autopartco.backend.shared.persistence.StateCodes;
import com.autopartco.backend.shared.security.TokenHashing;

import lombok.AllArgsConstructor;

@Service
@AllArgsConstructor
public class SessionRefreshService {
    private final AccountSessionRepository sessionRepository;
    private final AuthTokenService authTokenService;
    private final RotatedRefreshTokens rotatedRefreshTokens;

    /** Vida máxima de una sesión desde el inicio de sesión, por mucho que se renueve. */
    static final Duration MAX_SESSION_AGE = Duration.ofDays(90);

    @Transactional(noRollbackFor = UnauthorizedException.class)
    public LoginResponse refresh(String rawRefreshToken) {
        String tokenHash = TokenHashing.sha256Hex(rawRefreshToken.trim());
        AccountSession session = sessionRepository.lockByRefreshTokenHash(tokenHash)
                .orElseThrow(() -> rejectRotated(tokenHash));

        LocalDateTime now = LocalDateTime.now();
        if (session.getRevokedAt() != null || !session.getExpiredAt().isAfter(now)) {
            throw invalidRefreshToken();
        }

        LocalDateTime absoluteExpiry = session.getCreatedAt() == null
                ? null
                : session.getCreatedAt().plus(MAX_SESSION_AGE);
        if (absoluteExpiry != null && !absoluteExpiry.isAfter(now)) {
            session.setRevokedAt(now);
            throw invalidRefreshToken();
        }

        if (session.getAccount().getState() == null
                || !StateCodes.ACTIVE.equals(session.getAccount().getState().getCode())) {
            session.setRevokedAt(now);
            throw invalidRefreshToken();
        }

        AuthTokenService.TokenPair pair = authTokenService.issue(session.getAccount(), session.getId());
        session.setRefreshTokenHash(TokenHashing.sha256Hex(pair.response().refreshToken()));
        session.setExpiredAt(absoluteExpiry != null && absoluteExpiry.isBefore(pair.refreshExpiresAt())
                ? absoluteExpiry
                : pair.refreshExpiresAt());
        rotatedRefreshTokens.remember(tokenHash, session.getId());
        return pair.response();
    }

    /**
     * Un token ya rotado que vuelve a usarse fuera de la ventana de gracia indica que alguien más lo tiene:
     * se revoca la sesión entera para cortar también al poseedor del token vigente.
     */
    private UnauthorizedException rejectRotated(String tokenHash) {
        rotatedRefreshTokens.find(tokenHash)
                .filter(rotation -> rotation.rotatedAt().plus(RotatedRefreshTokens.GRACE).isBefore(Instant.now()))
                .flatMap(rotation -> sessionRepository.findById(rotation.sessionId()))
                .filter(session -> session.getRevokedAt() == null)
                .ifPresent(session -> session.setRevokedAt(LocalDateTime.now()));
        return invalidRefreshToken();
    }

    private UnauthorizedException invalidRefreshToken() {
        return new UnauthorizedException("INVALID_REFRESH_TOKEN", "El refresh token no es válido.");
    }
}
