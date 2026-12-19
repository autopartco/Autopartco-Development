package com.autopartco.backend.core.identity.internal;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;


@ExtendWith(MockitoExtension.class)
class LoginAttemptServiceTest {
    @Mock
    private LoginAttemptRepository repository;

    @Mock
    private LoginAttemptMapper loginAttemptMapper;

    @InjectMocks
    private LoginAttemptService loginAttemptService;

    @Test
    void throttlesAfterFiveConsecutiveFailuresFromTheSameIp() {
        UUID accountId = UUID.randomUUID();
        when(repository.findByAccountIdAndAttemptedAtAfter(any(), any(), any()))
                .thenReturn(List.of(attempt(false, A), attempt(false, A), attempt(false, A),
                        attempt(false, A), attempt(false, A)));

        assertTrue(loginAttemptService.isThrottled(accountId, A));
    }

    @Test
    void sixFailuresFromOneIpDoNotThrottleAnotherIp() {
        UUID accountId = UUID.randomUUID();
        when(repository.findByAccountIdAndAttemptedAtAfter(any(), any(), any()))
                .thenReturn(List.of(attempt(false, A), attempt(false, A), attempt(false, A),
                        attempt(false, A), attempt(false, A), attempt(false, A)));

        assertTrue(loginAttemptService.isThrottled(accountId, A));
        assertFalse(loginAttemptService.isThrottled(accountId, B));
    }

    @Test
    void aSuccessFromTheSameIpResetsTheCountAndOtherIpsAreSkipped() {
        UUID accountId = UUID.randomUUID();
        when(repository.findByAccountIdAndAttemptedAtAfter(any(), any(), any()))
                .thenReturn(List.of(attempt(false, A), attempt(false, B), attempt(false, A),
                        attempt(true, A), attempt(false, A), attempt(false, A), attempt(false, A)))
                .thenReturn(List.of(attempt(false, A), attempt(false, B), attempt(false, A),
                        attempt(false, B), attempt(false, A), attempt(false, A), attempt(false, A)));

        assertFalse(loginAttemptService.isThrottled(accountId, A));
        assertTrue(loginAttemptService.isThrottled(accountId, A));
    }

    private static final String A = "192.0.2.10";
    private static final String B = "198.51.100.7";

    private LoginAttempt attempt(boolean successful, String ipAddress) {
        LoginAttempt attempt = new LoginAttempt();
        attempt.setSuccessful(successful);
        attempt.setIpAddress(ipAddress);
        return attempt;
    }
}
