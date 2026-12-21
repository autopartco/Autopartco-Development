package com.autopartco.backend.marketplace.coverage;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.jspecify.annotations.Nullable;

import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.location.ColombiaBounds;

/**
 * Lista de espera «Avísame cuando lleguen» ({@code public.coverage_waitlist}, v2.19). El alta es idempotente y nunca
 * revela si el correo ya estaba: una inscripción pendiente igual (mismo correo y punto redondeado) no se duplica, y un
 * punto ya cubierto no se guarda. El punto se redondea a 0,01° aquí, no en el cliente. La baja borra la fila.
 */
@Service
public class CoverageWaitlist {
    static final int MAX_EMAIL = 254;
    static final int MAX_PLACE = 120;
    static final int MAX_CONSENT_VERSION = 20;
    static final Pattern EMAIL = Pattern.compile("^[^\\s@]{1,64}@[^\\s@]+\\.[^\\s@]{2,}$");
    static final Pattern CONTROL = Pattern.compile("\\p{Cntrl}");
    /** El lugar va en el asunto de un correo a una dirección no verificada: sin enlaces ni direcciones. */
    static final Pattern LINK_LIKE = Pattern.compile("(?i)(://|www\\.|@|\\.(com|co|net|org|io|xyz|info|me|ly)\\b)");
    static final Pattern MUNICIPALITY = Pattern.compile("^[0-9]{5}$");
    static final Pattern CONSENT_VERSION = Pattern.compile("^[0-9A-Za-z._-]{1,20}$");

    static final String INSERT_SQL = """
            insert into coverage_waitlist (email, place_label, municipality_code, latitude, longitude,
                                           consent_version, consented_at)
            values (:email, :place, :municipality, :lat, :lng, :consentVersion, :consentedAt)
            on conflict (lower(email), latitude, longitude) where notified_at is null do nothing
            """;

    static final String DELETE_SQL = "delete from coverage_waitlist where unsubscribe_token = :token";

    /** Lo que llega del formulario; se valida aquí. */
    public record JoinRequest(String email, String placeLabel, @Nullable String municipalityCode, BigDecimal latitude,
            BigDecimal longitude, Boolean consent, String consentVersion) {
    }

    private final JdbcClient jdbcClient;
    private final CoverageService coverage;
    private final Clock clock;

    @Autowired
    public CoverageWaitlist(JdbcClient jdbcClient, CoverageService coverage) {
        this(jdbcClient, coverage, Clock.systemUTC());
    }

    CoverageWaitlist(JdbcClient jdbcClient, CoverageService coverage, Clock clock) {
        this.jdbcClient = jdbcClient;
        this.coverage = coverage;
        this.clock = clock;
    }

    /** Valida y guarda la inscripción; no informa si ya existía ni si el punto estaba cubierto. */
    @Transactional
    public void join(JoinRequest request) {
        if (request == null || !Boolean.TRUE.equals(request.consent())) {
            throw new BadRequestException("WAITLIST_CONSENT_REQUIRED", "Acepta el tratamiento de datos para continuar.");
        }
        String email = normalizeEmail(request.email());
        String place = request.placeLabel() == null ? "" : request.placeLabel().strip();
        if (place.isEmpty() || place.length() > MAX_PLACE || CONTROL.matcher(place).find()
                || LINK_LIKE.matcher(place).find()) {
            throw new BadRequestException("WAITLIST_PLACE_INVALID", "Indica el lugar (hasta " + MAX_PLACE + " caracteres).");
        }
        String municipality = blankToNull(request.municipalityCode());
        if (municipality != null && !MUNICIPALITY.matcher(municipality).matches()) {
            throw new BadRequestException("WAITLIST_MUNICIPALITY_INVALID", "El código de municipio no es válido.");
        }
        String consentVersion = request.consentVersion() == null ? "" : request.consentVersion().strip();
        if (!CONSENT_VERSION.matcher(consentVersion).matches()) {
            throw new BadRequestException("WAITLIST_CONSENT_VERSION_INVALID", "Versión de consentimiento no válida.");
        }
        if (request.latitude() == null || request.longitude() == null
                || !ColombiaBounds.contains(request.latitude(), request.longitude())) {
            throw new BadRequestException("WAITLIST_POINT_INVALID", "La ubicación debe estar en Colombia.");
        }
        BigDecimal lat = CoverageService.round(request.latitude());
        BigDecimal lng = CoverageService.round(request.longitude());
        if (coverage.covers(coverage.nearest(lat, lng).orElse(null))) {
            return;
        }
        jdbcClient.sql(INSERT_SQL)
                .param("email", email)
                .param("place", place)
                .param("municipality", municipality)
                .param("lat", lat)
                .param("lng", lng)
                .param("consentVersion", consentVersion)
                .param("consentedAt", OffsetDateTime.now(clock))
                .update();
    }

    /** Borra la inscripción del token; un token inexistente no es error. */
    @Transactional
    public void unsubscribe(UUID token) {
        if (token != null) {
            jdbcClient.sql(DELETE_SQL).param("token", token).update();
        }
    }

    static String normalizeEmail(String raw) {
        String email = raw == null ? "" : raw.strip().toLowerCase(Locale.ROOT);
        if (email.length() > MAX_EMAIL || !EMAIL.matcher(email).matches()) {
            throw new BadRequestException("WAITLIST_EMAIL_INVALID", "Escribe un correo válido.");
        }
        return email;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

}
