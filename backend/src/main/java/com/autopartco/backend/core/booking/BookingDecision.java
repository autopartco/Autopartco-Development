package com.autopartco.backend.core.booking;

import java.time.OffsetDateTime;

import org.jspecify.annotations.Nullable;

import jakarta.validation.constraints.Size;

/**
 * Cuerpo de las acciones del almacén sobre una cita. {@code startsAt}: solo {@code propose}; {@code note}: obligatoria
 * en {@code reject} y {@code cancel}; {@code version}: la que el portal leyó (si no coincide, 409
 * {@code BOOKING_VERSION_CONFLICT}).
 */
public record BookingDecision(
        @Nullable OffsetDateTime startsAt,
        @Size(max = BookingRules.NOTE_MAX) @Nullable String note,
        @Nullable Long version
) {
    public static BookingDecision empty() {
        return new BookingDecision(null, null, null);
    }
}
