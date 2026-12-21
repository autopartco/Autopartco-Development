package com.autopartco.backend.marketplace.reviews;

import org.springframework.modulith.events.ApplicationModuleListener;
import com.autopartco.backend.shared.config.NotificationFailedException;

import org.springframework.stereotype.Component;

import com.autopartco.backend.shared.events.SaleDelivered;

import lombok.AllArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** Envía la invitación a calificar solo si la entrega se confirmó; un fallo de correo no revierte nada. */
@Component
@AllArgsConstructor
@Slf4j
class ReviewInvitationListener {
    private final ReviewInvitationService invitations;

    @ApplicationModuleListener
    void on(SaleDelivered event) {
        try {
            invitations.invite(event.orderId());
        } catch (RuntimeException exception) {
            // Sin el objeto de la excepción: el mensaje del transporte puede incluir destinatario o enlace.
            // La publicación queda pendiente y se reenvía (shared.config.EventPublicationJobs).
            throw new NotificationFailedException("Could not send review invitation", exception);
        }
    }
}
