package com.autopartco.backend.core.identity.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.Test;

import com.autopartco.backend.shared.config.AppProperties;

/** S11: el token de los enlaces de correo va en el fragmento, que el navegador no envía a ningún servidor. */
class EmailLinkTokenTest {

    @Test
    void theVerificationLinkCarriesTheTokenInTheFragment() {
        AppProperties properties = new AppProperties("https://api.autopartco.co", "https://autopartco.co/", null, null, null);
        EmailVerificationTokenService service = new EmailVerificationTokenService(
                mock(AccountTokenRepository.class), properties, mock(TokenMapper.class));

        String link = service.verificationLink("abc_DEF-123");

        assertThat(link).isEqualTo("https://autopartco.co/verify-email#token=abc_DEF-123").doesNotContain("?");
    }
}
