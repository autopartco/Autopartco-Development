package com.autopartco.backend.marketplace.coverage;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.util.UriComponentsBuilder;

import com.autopartco.backend.core.notification.EmailService;
import com.autopartco.backend.core.notification.Mail;
import com.autopartco.backend.core.organization.CoverageQueries;
import com.autopartco.backend.core.organization.CoverageQueries.VisibleBranch;
import com.autopartco.backend.shared.config.AppProperties;
import com.autopartco.backend.shared.events.ListingsChanged;

import lombok.extern.slf4j.Slf4j;

/**
 * Avisa a la lista de espera cuando una sede visible queda a {@code radiusKm} o menos (v2.19). Escucha
 * {@link ListingsChanged} tras el commit, en el pool de avisos; ignora los eventos sin sedes ni almacenes (catálogo,
 * {@code everything}). La única puerta contra reenvíos es {@code UPDATE … WHERE notified_at IS NULL}: el correo sale
 * solo si esa fila la marcó este hilo, y la misma sentencia borra el correo (Ley 1581: finalidad cumplida). Un fallo de envío no
 * se reintenta: queda en el log sin el destinatario.
 */
@Component
@Slf4j
public class CoverageArrivalNotifier {
    static final double KM_PER_DEGREE_LAT = 111.32;

    static final String ANY_PENDING_SQL = "select exists (select 1 from coverage_waitlist where notified_at is null)";

    /** Pendientes a ≤ radio: caja previa (usa el índice parcial) y luego haversine exacto. */
    static final String PENDING_NEAR_SQL = """
            select id, place_label, unsubscribe_token, distance_km from (
              select w.id, w.place_label, w.unsubscribe_token,
                     2 * 6371 * asin(sqrt(least(1.0,
                         power(sin(radians((w.latitude - :lat) / 2)), 2)
                         + cos(radians(:lat)) * cos(radians(w.latitude))
                           * power(sin(radians((w.longitude - :lng) / 2)), 2)))) as distance_km
              from coverage_waitlist w
              where w.notified_at is null
                and w.latitude between :south and :north
                and w.longitude between :west and :east
            ) near
            where distance_km <= :radius
            order by distance_km
            """;

    /**
     * Marca y borra el correo en la misma sentencia y devuelve el correo anterior: solo un hilo obtiene fila, y no hay
     * ventana en que la fila quede avisada con el correo guardado.
     */
    static final String CLAIM_SQL = """
            update coverage_waitlist w set notified_at = now(), notified_branch_id = :branchId, email = null
            from (select id, email from coverage_waitlist where id = :id and notified_at is null for update) old
            where w.id = old.id
            returning old.email
            """;

    record Pending(UUID id, String placeLabel, UUID unsubscribeToken, double distanceKm) {
    }

    private final JdbcClient jdbcClient;
    private final CoverageQueries queries;
    private final CoverageService coverage;
    private final EmailService emailService;
    private final AppProperties appProperties;

    public CoverageArrivalNotifier(JdbcClient jdbcClient, CoverageQueries queries, CoverageService coverage,
            EmailService emailService, AppProperties appProperties) {
        this.jdbcClient = jdbcClient;
        this.queries = queries;
        this.coverage = coverage;
        this.emailService = emailService;
        this.appProperties = appProperties;
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onListingsChanged(ListingsChanged event) {
        if (event == null || (event.branchIds().isEmpty() && event.storeIds().isEmpty())) {
            return;
        }
        try {
            notifyNear(event);
        } catch (RuntimeException exception) {
            log.error("Coverage waitlist notification failed ({})", exception.getClass().getSimpleName());
        }
    }

    void notifyNear(ListingsChanged event) {
        if (!Boolean.TRUE.equals(jdbcClient.sql(ANY_PENDING_SQL).query(Boolean.class).single())) {
            return;
        }
        for (VisibleBranch branch : queries.visibleBranches(event.branchIds(), event.storeIds())) {
            for (Pending pending : pendingNear(branch)) {
                notifyOne(branch, pending);
            }
        }
    }

    private List<Pending> pendingNear(VisibleBranch branch) {
        double radius = coverage.radiusKm();
        double lat = branch.latitude().doubleValue();
        double dLat = radius / KM_PER_DEGREE_LAT;
        double dLng = radius / (KM_PER_DEGREE_LAT * Math.max(0.1, Math.cos(Math.toRadians(lat))));
        BigDecimal lng = branch.longitude();
        return jdbcClient.sql(PENDING_NEAR_SQL)
                .param("lat", branch.latitude())
                .param("lng", lng)
                .param("south", BigDecimal.valueOf(lat - dLat))
                .param("north", BigDecimal.valueOf(lat + dLat))
                .param("west", lng.subtract(BigDecimal.valueOf(dLng)))
                .param("east", lng.add(BigDecimal.valueOf(dLng)))
                .param("radius", radius)
                .query((rs, row) -> new Pending(rs.getObject("id", UUID.class), rs.getString("place_label"),
                        rs.getObject("unsubscribe_token", UUID.class),
                        rs.getDouble("distance_km")))
                .list();
    }

    private void notifyOne(VisibleBranch branch, Pending pending) {
        Optional<String> claimed = jdbcClient.sql(CLAIM_SQL)
                .param("branchId", branch.branchId())
                .param("id", pending.id())
                .query(String.class)
                .optional();
        if (claimed.isEmpty()) {
            return;
        }
        try {
            emailService.send(claimed.get(), new Mail.CoverageArrived(pending.placeLabel(), branch.storeName(),
                    branch.city() == null ? "" : branch.city(),
                    BigDecimal.valueOf(pending.distanceKm()).setScale(1, RoundingMode.HALF_UP).doubleValue(),
                    link("/tiendas/" + branch.storeId(), null), link("/avisos/baja", pending.unsubscribeToken().toString())));
        } catch (RuntimeException exception) {
            // Sin el objeto de la excepción: el mensaje del transporte puede incluir el destinatario.
            log.warn("Coverage arrival email failed ({})", exception.getClass().getSimpleName());
        }
    }

    private String link(String path, String token) {
        UriComponentsBuilder builder = UriComponentsBuilder
                .fromUriString(appProperties.frontendBaseUrl().replaceAll("/+$", "") + path);
        if (token != null) {
            // En el fragmento (#token=): no llega a servidores, registros ni al Referer.
            builder.fragment("token=" + token);
        }
        return builder.build().toUriString();
    }
}
