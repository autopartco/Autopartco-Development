package com.autopartco.backend.core.notification;

import java.time.LocalDateTime;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

/**
 * Notificación in-app. {@code link}: ruta interna del frontend ({@code /…}) a la que lleva, o {@code null}.
 * {@code archived}: está en el histórico (se «limpió» de la bandeja).
 */
public record NotificationResponse(
        UUID id,
        NotificationKind kind,
        String title,
        String message,
        @Nullable String link,
        boolean read,
        boolean archived,
        LocalDateTime createdAt
) {
}
