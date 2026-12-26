package com.autopartco.backend.core.notification;

import org.springframework.mail.MailPreparationException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import com.autopartco.backend.shared.config.AppProperties;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import lombok.AllArgsConstructor;

/**
 * Envío de correos transaccionales (B13): un solo {@link #send(String, Mail)} para todas las plantillas. Cada
 * {@link Mail} lleva su modelo y se redacta a sí mismo; aquí solo se arma el mensaje HTML con alternativa de texto.
 */
@Service
@AllArgsConstructor
public class EmailService {
    private final JavaMailSender mailSender;
    private final AppProperties appProperties;

    public void send(String to, Mail mail) {
        Mail.Rendered rendered = mail.render();
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(appProperties.emailVerification().from());
            helper.setTo(to);
            helper.setSubject(rendered.subject());
            helper.setText(rendered.text(), rendered.html());
            mailSender.send(message);
        } catch (MessagingException exception) {
            throw new MailPreparationException(exception);
        }
    }
}
