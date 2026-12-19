package com.autopartco.backend.storesuite.onboarding;

import org.springframework.modulith.events.ApplicationModuleListener;
import com.autopartco.backend.shared.config.NotificationFailedException;

import org.springframework.stereotype.Component;

import com.autopartco.backend.core.notification.SellerSetupMailer;

import lombok.AllArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** Envía el correo de configuración solo si la transacción que lo pidió se confirmó. */
@Component
@AllArgsConstructor
@Slf4j
class SetupLinkMailListener {
    private final SellerSetupMailer sellerSetupMailer;

    @ApplicationModuleListener
    void on(SetupLinkIssued event) {
        try {
            sellerSetupMailer.send(event.applicantEmail(), event.applicantGivenName());
        } catch (RuntimeException exception) {
            // Sin el objeto de la excepción: el mensaje del transporte puede incluir destinatario o enlace.
            // La publicación queda pendiente y se reenvía (shared.config.EventPublicationJobs).
            throw new NotificationFailedException("Could not send seller setup link", exception);
        }
    }
}
