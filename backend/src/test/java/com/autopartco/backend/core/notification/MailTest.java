package com.autopartco.backend.core.notification;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;

/** B13: cada plantilla se redacta por su modelo, con asunto en una línea y el HTML escapado. */
class MailTest {
    private static final String NAME = "Ana <script>";
    private static final String LINK = "https://autopartco.co/x";
    private static final LocalDateTime EXPIRES = LocalDateTime.of(2026, 11, 12, 15, 40);
    private static final Mail.Booking BOOKING = new Mail.Booking("CT-1", "Alineación", "Taller\nSur", "Centro",
            "17 de noviembre de 2026, 9:00 a. m.", "Nota", "Traer <b>llave</b>");

    static List<Mail> everyTemplate() {
        return List.of(
                new Mail.EmailVerification(NAME, LINK, "123456", 60, 30),
                new Mail.TwoFactorCode(NAME, "654321", "iniciar sesión", 10),
                new Mail.SecurityNotice(NAME, "Contraseña cambiada", "Cambiaste tu contraseña."),
                new Mail.LoginAlert(NAME, "hoy", "Chrome", "190.1.x.x"),
                new Mail.AccountUnlock(NAME, LINK),
                new Mail.PasswordRecovery(NAME, "ABC123", EXPIRES),
                new Mail.CoverageArrived("Montería", "Repuestos", "Montería", 3.25, LINK, LINK),
                new Mail.ReviewReminder(NAME, 1042, LINK, LINK),
                new Mail.ReviewInvitation(NAME, 1042, LINK),
                new Mail.QuestionAsked("Repuestos", "Filtro\r\nde aceite", "¿Sirve?", LINK),
                new Mail.QuestionAnswered(NAME, "Repuestos", "Filtro", "¿Sirve?", "Sí", LINK),
                new Mail.SellerOnboarding(NAME, LINK),
                new Mail.StoreAlerts("Repuestos", List.of("Stock bajo"), LINK),
                new Mail.BookingRequested(BOOKING, LINK),
                new Mail.BookingUpdate(NAME, "Cita confirmada", "Tu cita quedó confirmada.", BOOKING, LINK),
                new Mail.CollaboratorInvitation("Repuestos", "Vendedor", LINK, EXPIRES));
    }

    @Test
    void everyTemplateIsCoveredAndRendersSubjectTextAndEscapedHtml() {
        List<String> covered = everyTemplate().stream().map(mail -> mail.getClass().getName()).toList();
        assertThat(covered).containsExactlyInAnyOrderElementsOf(
                Arrays.stream(Mail.class.getPermittedSubclasses()).map(Class::getName).toList());
        for (Mail mail : everyTemplate()) {
            Mail.Rendered rendered = mail.render();
            assertThat(rendered.subject()).as(mail.getClass().getSimpleName()).isNotBlank().doesNotContain("\n", "\r");
            assertThat(rendered.text()).isNotBlank();
            assertThat(rendered.html()).doesNotContain("<script>", "<b>llave</b>");
        }
    }

    @Test
    void keepsTheExistingWording() {
        assertThat(new Mail.PasswordRecovery("Ana", "ABC123", EXPIRES).render().text())
                .contains("Vence el 12 de noviembre de 2026, 3:40");
        assertThat(new Mail.CoverageArrived("Montería", "Repuestos", "Montería", 3.25, LINK, LINK).render())
                .satisfies(rendered -> {
                    assertThat(rendered.subject()).isEqualTo("Ya hay almacenes Autopartco cerca de Montería");
                    assertThat(rendered.text()).contains("a 3,3 km");
                });
        assertThat(new Mail.EmailVerification("Ana", LINK, "123456", 60, 30).render().text())
                .contains("vence en 1 hora", "vence en 30 minutos");
        assertThat(new Mail.StoreAlerts("Repuestos", List.of("a", "b"), LINK).render().subject())
                .isEqualTo("2 alertas nuevas en Repuestos");
    }
}
