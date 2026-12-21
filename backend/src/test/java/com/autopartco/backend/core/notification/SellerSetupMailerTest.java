package com.autopartco.backend.core.notification;

import static org.mockito.ArgumentMatchers.any;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import com.autopartco.backend.shared.config.AppProperties;

class SellerSetupMailerTest {
    @Test
    void theLinkPointsToTheFrontendSetupPageWithoutAnyQueryOrToken() {
        EmailService emailService = mock(EmailService.class);
        AppProperties properties = mock(AppProperties.class);
        org.mockito.Mockito.when(properties.frontendBaseUrl()).thenReturn("https://app.autopartco.test/");

        new SellerSetupMailer(emailService, properties).send("ana@example.com", "Ana");

        ArgumentCaptor<Mail.SellerOnboarding> mail = ArgumentCaptor.forClass(Mail.SellerOnboarding.class);
        verify(emailService).send(eq("ana@example.com"), mail.capture());
        org.junit.jupiter.api.Assertions.assertEquals("Ana", mail.getValue().fullName());
        org.junit.jupiter.api.Assertions.assertEquals("https://app.autopartco.test/seller/setup",
                mail.getValue().setupLink());
        assertFalse(mail.getValue().setupLink().contains("?"));
    }
}
