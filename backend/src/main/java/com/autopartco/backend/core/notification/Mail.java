package com.autopartco.backend.core.notification;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Correo transaccional por plantilla (B13): cada record es una plantilla y sus campos son el modelo. Se envía con
 * {@link EmailService#send(String, Mail)}; la redacción (asunto, texto y HTML) vive en {@link AccountMails} y
 * {@link MarketplaceMails}. Los textos llegan sin escapar: las plantillas escapan lo que va al HTML.
 */
public sealed interface Mail {

    /** Asunto, alternativa de texto y HTML ya redactados. */
    record Rendered(String subject, String text, String html) {
    }

    /** Redacta el correo según su plantilla. */
    default Rendered render() {
        return switch (this) {
            case EmailVerification m -> AccountMails.emailVerification(m.fullName(), m.verificationLink(), m.code(),
                    m.linkValidMinutes(), m.codeValidMinutes());
            case TwoFactorCode m -> AccountMails.twoFactorCode(m.fullName(), m.code(), m.purposeText(),
                    m.validMinutes());
            case SecurityNotice m -> AccountMails.securityNotice(m.fullName(), m.title(), m.message());
            case LoginAlert m -> AccountMails.loginAlert(m.fullName(), m.when(), m.device(), m.maskedIp());
            case AccountUnlock m -> AccountMails.accountUnlock(m.fullName(), m.unlockLink());
            case PasswordRecovery m -> AccountMails.passwordRecovery(m.fullName(), m.token(), m.expiresAt());
            case CoverageArrived m -> MarketplaceMails.coverageArrived(m.placeLabel(), m.storeName(), m.city(),
                    m.distanceKm(), m.storeLink(), m.unsubscribeLink());
            case ReviewReminder m -> MarketplaceMails.reviewReminder(m.givenName(), m.orderNumber(), m.reviewLink(),
                    m.settingsLink());
            case ReviewInvitation m -> MarketplaceMails.reviewInvitation(m.givenName(), m.orderNumber(),
                    m.reviewLink());
            case QuestionAsked m -> MarketplaceMails.questionAsked(m.storeName(), m.productName(), m.question(),
                    m.portalLink());
            case QuestionAnswered m -> MarketplaceMails.questionAnswered(m.givenName(), m.storeName(),
                    m.productName(), m.question(), m.answer(), m.productLink());
            case SellerOnboarding m -> MarketplaceMails.sellerOnboarding(m.fullName(), m.setupLink());
            case StoreAlerts m -> MarketplaceMails.storeAlerts(m.storeName(), m.alertLines(), m.portalLink());
            case BookingRequested m -> MarketplaceMails.bookingRequested(m.booking(), m.portalLink());
            case BookingUpdate m -> MarketplaceMails.bookingUpdate(m.givenName(), m.title(), m.message(),
                    m.booking(), m.link());
            case CollaboratorInvitation m -> MarketplaceMails.sellerCollaboratorInvitation(m.storeName(),
                    m.roleName(), m.invitationLink(), m.expiresAt());
        };
    }

    /** Botón de verificación y código de 6 dígitos. */
    record EmailVerification(String fullName, String verificationLink, String code, long linkValidMinutes,
            long codeValidMinutes) implements Mail {
    }

    /** Código de verificación en dos pasos; {@code purposeText} en minúsculas («iniciar sesión»). */
    record TwoFactorCode(String fullName, String code, String purposeText, long validMinutes) implements Mail {
    }

    /** Aviso de seguridad de la cuenta (contraseña o correo cambiados); {@code message} es texto plano. */
    record SecurityNotice(String fullName, String title, String message) implements Mail {
    }

    /** Inicio de sesión desde un dispositivo nuevo; los datos llegan resumidos (IP enmascarada). */
    record LoginAlert(String fullName, String when, String device, String maskedIp) implements Mail {
    }

    record AccountUnlock(String fullName, String unlockLink) implements Mail {
    }

    record PasswordRecovery(String fullName, String token, LocalDateTime expiresAt) implements Mail {
    }

    /** Aviso único de la lista de espera de cobertura (v2.19). */
    record CoverageArrived(String placeLabel, String storeName, String city, double distanceKm, String storeLink,
            String unsubscribeLink) implements Mail {
    }

    /** Recordatorio de calificación (como máximo dos por venta). */
    record ReviewReminder(String givenName, long orderNumber, String reviewLink, String settingsLink)
            implements Mail {
    }

    /** Invitación a calificar un pedido entregado. */
    record ReviewInvitation(String givenName, long orderNumber, String reviewLink) implements Mail {
    }

    /** Aviso al almacén de una pregunta nueva. */
    record QuestionAsked(String storeName, String productName, String question, String portalLink)
            implements Mail {
    }

    /** Aviso al comprador de que respondieron su pregunta. */
    record QuestionAnswered(String givenName, String storeName, String productName, String question, String answer,
            String productLink) implements Mail {
    }

    /** Solicitud de vendedor aprobada, con el enlace para configurar el almacén. */
    record SellerOnboarding(String fullName, String setupLink) implements Mail {
    }

    /** Alertas nuevas de un almacén; {@code alertLines} ya redactadas. */
    record StoreAlerts(String storeName, List<String> alertLines, String portalLink) implements Mail {
        public StoreAlerts {
            alertLines = List.copyOf(alertLines);
        }
    }

    /**
     * Detalle de una cita de servicio. {@code when} ya viene formateado en hora de Colombia; {@code note} (del
     * comprador o del almacén) es opcional.
     */
    record Booking(String code, String serviceName, String storeName, String branchName, String when,
            String noteLabel, String note) {
    }

    /** Aviso al almacén de una solicitud de cita nueva. */
    record BookingRequested(Booking booking, String portalLink) implements Mail {
    }

    /** Aviso al comprador sobre su cita; {@code title} y {@code message} ya redactados. */
    record BookingUpdate(String givenName, String title, String message, Booking booking, String link)
            implements Mail {
    }

    /** Invitación a colaborar en un almacén. */
    record CollaboratorInvitation(String storeName, String roleName, String invitationLink, LocalDateTime expiresAt)
            implements Mail {
    }
}
