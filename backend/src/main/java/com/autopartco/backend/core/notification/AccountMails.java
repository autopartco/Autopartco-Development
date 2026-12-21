package com.autopartco.backend.core.notification;

import static com.autopartco.backend.core.notification.MailFormat.EXPIRY;
import static com.autopartco.backend.core.notification.MailFormat.formatMinutes;

import java.time.LocalDateTime;

/**
 * Correos de la cuenta (verificación, códigos, avisos de seguridad, desbloqueo y recuperación).
 * Solo redacta: el envío es {@link EmailService#send}.
 */
final class AccountMails {
    private AccountMails() {
    }

    /** Correo HTML (con alternativa de texto) con el botón de verificación y el código de 6 dígitos. */
    static Mail.Rendered emailVerification(String fullName,
            String verificationLink,
            String code,
            long linkValidMinutes,
            long codeValidMinutes
    ) {
        String text = """
                Hola %s,

                Recibimos una solicitud para crear tu cuenta en Autopartco.

                Para activarla, abre este enlace (vence en %s):
                %s

                O ingresa este código de verificación (vence en %s):
                %s

                Si no solicitaste esta cuenta, puedes ignorar este correo.
                """.formatted(fullName, formatMinutes(linkValidMinutes), verificationLink,
                formatMinutes(codeValidMinutes), code);

        String html = EmailTemplate.layout("Verifica tu correo",
                EmailTemplate.paragraph("Hola " + EmailTemplate.escape(fullName) + ",")
                        + EmailTemplate.paragraph("Recibimos una solicitud para crear tu cuenta en Autopartco. "
                                + "Confirma tu correo para activarla.")
                        + EmailTemplate.button("Verificar mi correo", verificationLink)
                        + EmailTemplate.note("El enlace vence en " + formatMinutes(linkValidMinutes) + ".")
                        + EmailTemplate.paragraph("¿Prefieres ingresar un código? Escríbelo en la pantalla de verificación:")
                        + EmailTemplate.highlightedCode(code)
                        + EmailTemplate.note("El código vence en " + formatMinutes(codeValidMinutes) + ".")
                        + EmailTemplate.note("Si no solicitaste esta cuenta, puedes ignorar este correo."));

        return new Mail.Rendered("Verifica tu correo en Autopartco", text, html);
    }

    /**
     * Código de verificación en dos pasos. {@code purposeText} describe la acción en minúsculas
     * (p. ej. «iniciar sesión», «activar la verificación en dos pasos»).
     */
    static Mail.Rendered twoFactorCode(String fullName, String code, String purposeText, long validMinutes) {
        String text = """
                Hola %s,

                Usa este código para %s en Autopartco (vence en %s):
                %s

                Si no fuiste tú, cambia tu contraseña: alguien podría conocerla.
                """.formatted(fullName, purposeText, formatMinutes(validMinutes), code);

        String html = EmailTemplate.layout("Tu código de verificación",
                EmailTemplate.paragraph("Hola " + EmailTemplate.escape(fullName) + ",")
                        + EmailTemplate.paragraph("Usa este código para " + EmailTemplate.escape(purposeText)
                                + " en Autopartco:")
                        + EmailTemplate.highlightedCode(code)
                        + EmailTemplate.note("El código vence en " + formatMinutes(validMinutes)
                                + " y solo puede usarse una vez.")
                        + EmailTemplate.note("Si no fuiste tú, cambia tu contraseña: alguien podría conocerla."));

        return new Mail.Rendered("Tu código de verificación de Autopartco", text, html);
    }

    /** Aviso de seguridad de la cuenta (contraseña o correo cambiados). {@code message} es texto plano. */
    static Mail.Rendered securityNotice(String fullName, String title, String message) {
        String text = """
                Hola %s,

                %s

                Si no fuiste tú, recupera tu contraseña de inmediato desde "¿Olvidaste tu contraseña?" y escríbenos.
                """.formatted(fullName, message);
        String html = EmailTemplate.layout(title,
                EmailTemplate.paragraph("Hola " + EmailTemplate.escape(fullName) + ",")
                        + EmailTemplate.paragraph(EmailTemplate.escape(message))
                        + EmailTemplate.note("Si no fuiste tú, recupera tu contraseña de inmediato desde "
                                + "«¿Olvidaste tu contraseña?» y escríbenos."));
        return new Mail.Rendered(title + " · Autopartco", text, html);
    }

    static Mail.Rendered loginAlert(String fullName, String when, String device, String maskedIp) {
        String text = """
                Hola %s,

                Detectamos un nuevo inicio de sesión en tu cuenta de Autopartco.

                Fecha: %s (hora de Colombia)
                Dispositivo: %s
                Dirección IP aproximada: %s

                Si fuiste tú, no tienes que hacer nada. Si no lo reconoces, cambia tu contraseña y cierra las
                demás sesiones desde tu cuenta.
                """.formatted(fullName, when, device, maskedIp);

        String html = EmailTemplate.layout("Nuevo inicio de sesión",
                EmailTemplate.paragraph("Hola " + EmailTemplate.escape(fullName) + ",")
                        + EmailTemplate.paragraph("Detectamos un nuevo inicio de sesión en tu cuenta de Autopartco.")
                        + EmailTemplate.detail("Fecha", when + " (hora de Colombia)", true)
                        + EmailTemplate.detail("Dispositivo", device, false)
                        + EmailTemplate.detail("Dirección IP aproximada", maskedIp, true)
                        + EmailTemplate.note("Si fuiste tú, no tienes que hacer nada. Si no lo reconoces, cambia tu "
                                + "contraseña y cierra las demás sesiones desde tu cuenta."));

        return new Mail.Rendered("Nuevo inicio de sesión en Autopartco", text, html);
    }

    static Mail.Rendered accountUnlock(String fullName, String unlockLink) {
        String text = """
                Hola %s,

                Tu cuenta fue bloqueada por varios intentos de inicio de sesión fallidos.
                Para desbloquearla, abre este enlace:
                %s

                Si no solicitaste este desbloqueo, puedes ignorar este correo.
                """.formatted(fullName, unlockLink);
        String html = EmailTemplate.layout("Desbloquea tu cuenta",
                EmailTemplate.paragraph("Hola " + EmailTemplate.escape(fullName) + ",")
                        + EmailTemplate.paragraph("Bloqueamos tu cuenta por varios intentos de inicio de sesión fallidos. "
                                + "Para desbloquearla, usa este botón:")
                        + EmailTemplate.button("Desbloquear mi cuenta", unlockLink)
                        + EmailTemplate.note("Si no fuiste tú, ignora este correo y considera cambiar tu contraseña."));
        return new Mail.Rendered("Desbloquea tu cuenta de Autopartco", text, html);
    }

    static Mail.Rendered passwordRecovery(String fullName, String token, LocalDateTime expiresAt) {
        String expires = EXPIRY.format(expiresAt);
        String text = """
                Hola %s,

                Recibimos una solicitud para cambiar la contraseña de tu cuenta.
                Usa este código en el formulario de recuperación:
                %s

                Vence el %s y solo puede utilizarse una vez.
                Si no solicitaste este cambio, puedes ignorar este correo.
                """.formatted(fullName, token, expires);
        String html = EmailTemplate.layout("Recupera tu contraseña",
                EmailTemplate.paragraph("Hola " + EmailTemplate.escape(fullName) + ",")
                        + EmailTemplate.paragraph("Recibimos una solicitud para cambiar la contraseña de tu cuenta. "
                                + "Copia este código en el formulario de recuperación:")
                        + EmailTemplate.highlightedCode(token)
                        + EmailTemplate.note("Vence el " + EmailTemplate.escape(expires) + " y solo sirve una vez. "
                                + "Si no pediste el cambio, ignora este correo: tu contraseña sigue igual."));
        return new Mail.Rendered("Recupera tu contraseña de Autopartco", text, html);
    }
}
