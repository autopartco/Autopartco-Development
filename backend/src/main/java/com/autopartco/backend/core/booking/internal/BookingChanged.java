package com.autopartco.backend.core.booking.internal;

import java.util.UUID;

import com.autopartco.backend.core.booking.BookingStatus;

/**
 * Una cita se creó ({@code previous} nulo) o cambió de estado. Se publica dentro de la transacción; los avisos se envían
 * después del commit. {@code buyerReason} solo viaja al aviso del almacén cuando el comprador cancela. El evento se guarda en
 * {@code event_publication} hasta que el aviso sale; si no sale, se borra a los pocos días (shared.config.EventPublicationJobs).
 */
public record BookingChanged(UUID bookingId, BookingStatus previous, BookingStatus status, String buyerReason) {
}
