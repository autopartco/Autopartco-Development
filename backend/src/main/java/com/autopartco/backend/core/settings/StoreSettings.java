package com.autopartco.backend.core.settings;

import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

/**
 * Configuración del almacén ({@code store.configuration}) con valores por defecto. No incluye {@code description} ni
 * {@code publicProfile} (perfil del almacén), que siguen en la misma columna y no se tocan desde aquí.
 */
public record StoreSettings(
        Contact contact,
        Profile profile,
        Catalog catalog,
        Notifications notifications,
        Security security
) {
    /**
     * {@code whatsappMessage} admite {@code {producto}} y debe contener {@code {enlace}}; {@code whatsappServiceMessage}
     * (mensaje para servicios) admite {@code {servicio}}, {@code {sucursal}} y debe contener {@code {enlace}}.
     */
    public record Contact(boolean whatsappEnabled, String whatsappMessage, String whatsappServiceMessage) {
        /** Sin mensaje de servicios (se usa el de por defecto). */
        public Contact(boolean whatsappEnabled, String whatsappMessage) {
            this(whatsappEnabled, whatsappMessage, null);
        }
    }

    public record Profile(boolean showBranchesMap, List<UUID> featuredProductIds, @Nullable String tagline) {
        public Profile {
            featuredProductIds = featuredProductIds == null ? List.of() : List.copyOf(featuredProductIds);
        }
    }

    public record Catalog(boolean showExactStock) {
    }

    /**
     * {@code questions}: correo a los destinatarios por cada pregunta nueva sobre un producto del almacén;
     * {@code newBooking}: correo por cada solicitud de cita de servicio.
     */
    public record Notifications(
            boolean newOrder,
            boolean lowStock,
            boolean newReview,
            boolean weeklyReport,
            boolean questions,
            boolean newBooking,
            List<String> recipients
    ) {
        public Notifications {
            recipients = recipients == null ? List.of() : List.copyOf(recipients);
        }

        /** Con {@code newBooking} activo (valor por defecto). */
        public Notifications(boolean newOrder, boolean lowStock, boolean newReview, boolean weeklyReport,
                boolean questions, List<String> recipients) {
            this(newOrder, lowStock, newReview, weeklyReport, questions, true, recipients);
        }
    }

    public record Security(boolean requireStaffTwoFactor) {
    }
}
