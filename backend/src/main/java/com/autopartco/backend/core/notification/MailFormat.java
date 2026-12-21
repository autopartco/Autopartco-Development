package com.autopartco.backend.core.notification;

import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** Formatos comunes de los correos. */
final class MailFormat {
    /** Fechas de vencimiento legibles: «12 de noviembre de 2026, 3:40 p. m.» (hora de Colombia). */
    static final DateTimeFormatter EXPIRY =
            DateTimeFormatter.ofPattern("d 'de' MMMM 'de' yyyy, h:mm a", Locale.forLanguageTag("es-CO"));

    private MailFormat() {
    }

    static String formatKm(double distanceKm) {
        return String.format(Locale.forLanguageTag("es-CO"), "%.1f", distanceKm);
    }

    static String formatMinutes(long minutes) {
        if (minutes >= 60 && minutes % 60 == 0) {
            long hours = minutes / 60;
            return hours + (hours == 1 ? " hora" : " horas");
        }
        return minutes + (minutes == 1 ? " minuto" : " minutos");
    }

    /** Asunto en una línea (sin saltos que alteren las cabeceras). */
    static String oneLine(String value) {
        return value == null ? "" : value.replaceAll("[\\r\\n]+", " ").strip();
    }
}
