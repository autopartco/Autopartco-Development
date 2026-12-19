package com.autopartco.backend.core.identity.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.autopartco.backend.core.identity.LoginResponse;
import com.autopartco.backend.shared.persistence.State;
import com.autopartco.backend.shared.error.UnauthorizedException;
import com.autopartco.backend.shared.security.TokenHashing;

@ExtendWith(MockitoExtension.class)
class SessionRefreshServiceTest {
    @Mock
    private AccountSessionRepository sessionRepository;

    @Mock
    private AuthTokenService authTokenService;

    @Mock
    private RotatedRefreshTokens rotatedRefreshTokens;

    @InjectMocks
    private SessionRefreshService sessionRefreshService;

    @Test
    void rotatesTokenHashAndReturnsNewTokenPairForSameSession() {
        UUID sessionId = UUID.randomUUID();
        Account account = mock(Account.class);
        State activeState = new State();
        activeState.setCode("ACTIVE");
        when(account.getState()).thenReturn(activeState);

        AccountSession session = mock(AccountSession.class);
        when(session.getRevokedAt()).thenReturn(null);
        when(session.getExpiredAt()).thenReturn(LocalDateTime.now().plusDays(1));
        when(session.getAccount()).thenReturn(account);
        when(session.getId()).thenReturn(sessionId);
        when(sessionRepository.lockByRefreshTokenHash(TokenHashing.sha256Hex("old-token")))
                .thenReturn(Optional.of(session));

        LoginResponse response = new LoginResponse("new-access", "new-refresh", "Bearer", 300);
        when(authTokenService.issue(account, sessionId)).thenReturn(new AuthTokenService.TokenPair(
                response,
                LocalDateTime.now().plusDays(30),
                sessionId
        ));

        assertEquals(response, sessionRefreshService.refresh(" old-token "));
        verify(session).setRefreshTokenHash(TokenHashing.sha256Hex("new-refresh"));
        verify(rotatedRefreshTokens).remember(TokenHashing.sha256Hex("old-token"), sessionId);
    }

    @Test
    void sessionsOlderThanTheAbsoluteCapAreRevokedEvenIfTheRefreshIsValid() {
        AccountSession session = mock(AccountSession.class);
        when(session.getRevokedAt()).thenReturn(null);
        when(session.getExpiredAt()).thenReturn(LocalDateTime.now().plusDays(10));
        when(session.getCreatedAt()).thenReturn(LocalDateTime.now().minusDays(91));
        when(sessionRepository.lockByRefreshTokenHash(TokenHashing.sha256Hex("old-token")))
                .thenReturn(Optional.of(session));

        assertThrows(UnauthorizedException.class, () -> sessionRefreshService.refresh("old-token"));
        verify(session).setRevokedAt(any());
        verify(authTokenService, never()).issue(any(), any());
    }

    @Test
    void renewalNeverExtendsTheSessionPastTheAbsoluteCap() {
        UUID sessionId = UUID.randomUUID();
        Account account = mock(Account.class);
        State activeState = new State();
        activeState.setCode("ACTIVE");
        when(account.getState()).thenReturn(activeState);
        LocalDateTime createdAt = LocalDateTime.now().minusDays(80);
        AccountSession session = mock(AccountSession.class);
        when(session.getExpiredAt()).thenReturn(LocalDateTime.now().plusDays(1));
        when(session.getCreatedAt()).thenReturn(createdAt);
        when(session.getAccount()).thenReturn(account);
        when(session.getId()).thenReturn(sessionId);
        when(sessionRepository.lockByRefreshTokenHash(TokenHashing.sha256Hex("old-token")))
                .thenReturn(Optional.of(session));
        when(authTokenService.issue(account, sessionId)).thenReturn(new AuthTokenService.TokenPair(
                new LoginResponse("a", "new-refresh", "Bearer", 300), LocalDateTime.now().plusDays(30), sessionId));

        sessionRefreshService.refresh("old-token");

        verify(session).setExpiredAt(createdAt.plus(SessionRefreshService.MAX_SESSION_AGE));
    }

    @Test
    void reusingARotatedTokenAfterTheGraceWindowRevokesTheWholeSession() {
        UUID sessionId = UUID.randomUUID();
        String oldHash = TokenHashing.sha256Hex("stolen-token");
        when(sessionRepository.lockByRefreshTokenHash(oldHash)).thenReturn(Optional.empty());
        when(rotatedRefreshTokens.find(oldHash)).thenReturn(Optional.of(new RotatedRefreshTokens.Rotation(
                sessionId, Instant.now().minus(Duration.ofMinutes(5)))));
        AccountSession session = mock(AccountSession.class);
        when(session.getRevokedAt()).thenReturn(null);
        when(sessionRepository.findById(sessionId)).thenReturn(Optional.of(session));

        assertThrows(UnauthorizedException.class, () -> sessionRefreshService.refresh("stolen-token"));
        verify(session).setRevokedAt(any());
    }

    @Test
    void reusingARotatedTokenWithinTheGraceWindowOnlyFailsWithoutRevoking() {
        String oldHash = TokenHashing.sha256Hex("old-token");
        when(sessionRepository.lockByRefreshTokenHash(oldHash)).thenReturn(Optional.empty());
        when(rotatedRefreshTokens.find(oldHash)).thenReturn(Optional.of(new RotatedRefreshTokens.Rotation(
                UUID.randomUUID(), Instant.now())));

        assertThrows(UnauthorizedException.class, () -> sessionRefreshService.refresh("old-token"));
        verify(sessionRepository, never()).findById(any());
    }

    @Test
    void rejectsExpiredRefreshTokens() {
        AccountSession session = mock(AccountSession.class);
        when(session.getRevokedAt()).thenReturn(null);
        when(session.getExpiredAt()).thenReturn(LocalDateTime.now().minusSeconds(1));
        when(sessionRepository.lockByRefreshTokenHash(TokenHashing.sha256Hex("old-token")))
                .thenReturn(Optional.of(session));

        assertThrows(UnauthorizedException.class, () -> sessionRefreshService.refresh("old-token"));
    }
}
