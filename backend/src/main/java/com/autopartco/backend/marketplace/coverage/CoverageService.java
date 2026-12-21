package com.autopartco.backend.marketplace.coverage;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.autopartco.backend.core.organization.CoverageQueries;
import com.autopartco.backend.core.organization.CoverageQueries.CoverageCity;
import com.autopartco.backend.core.organization.CoverageQueries.NearestBranch;
import com.autopartco.backend.shared.cache.AppCaches;
import com.autopartco.backend.shared.cache.ResilientCacheManager;
import com.autopartco.backend.shared.cache.TypedCache;
import com.autopartco.backend.shared.events.ListingsChanged;

import tools.jackson.core.type.TypeReference;

/**
 * Cobertura por distancia (v2.19): un punto está cubierto si hay una sede visible a {@code radiusKm} o menos. El punto
 * se redondea a 0,01° (~1 km) antes de consultar y de usarse como clave de caché. Cachés de 5 min invalidadas tras el
 * commit de un {@link ListingsChanged} que toque sedes o almacenes.
 */
@Service
public class CoverageService {
    static final int POINT_SCALE = 2;

    private final CoverageQueries queries;
    private final int radiusKm;
    private final TypedCache<List<CoverageCity>> cities;
    private final TypedCache<NearestCache> points;

    /** Valor cacheable de {@link CoverageQueries#nearest}: {@code branch} nulo si no hay sedes visibles. */
    public record NearestCache(NearestBranch branch) {
    }

    @Autowired
    public CoverageService(CoverageQueries queries, ResilientCacheManager caches,
            @Value("${app.coverage.radius-km:30}") int radiusKm) {
        this(queries, radiusKm,
                caches.typed(AppCaches.COVERAGE_CITIES, new TypeReference<List<CoverageCity>>() {
                }.getType()),
                caches.typed(AppCaches.COVERAGE_POINT, NearestCache.class));
    }

    /** Sin caché (pruebas). */
    CoverageService(CoverageQueries queries, int radiusKm) {
        this(queries, radiusKm, null, null);
    }

    private CoverageService(CoverageQueries queries, int radiusKm, TypedCache<List<CoverageCity>> cities,
            TypedCache<NearestCache> points) {
        if (radiusKm < 1) {
            throw new IllegalArgumentException("app.coverage.radius-km debe ser positivo");
        }
        this.queries = queries;
        this.radiusKm = radiusKm;
        this.cities = cities;
        this.points = points;
    }

    public int radiusKm() {
        return radiusKm;
    }

    public List<CoverageCity> cities() {
        return cities == null ? queries.cities() : cities.get("all", () -> List.copyOf(queries.cities()));
    }

    /** Sede visible más cercana al punto ya validado (dentro de Colombia). */
    public Optional<NearestBranch> nearest(BigDecimal lat, BigDecimal lng) {
        BigDecimal roundedLat = round(lat);
        BigDecimal roundedLng = round(lng);
        if (points == null) {
            return queries.nearest(roundedLat, roundedLng);
        }
        String key = roundedLat.toPlainString() + "," + roundedLng.toPlainString();
        return Optional.ofNullable(points.get(key,
                () -> new NearestCache(queries.nearest(roundedLat, roundedLng).orElse(null))).branch());
    }

    public boolean covers(NearestBranch nearest) {
        return nearest != null && nearest.distanceKm().compareTo(BigDecimal.valueOf(radiusKm)) <= 0;
    }

    static BigDecimal round(BigDecimal coordinate) {
        return coordinate.setScale(POINT_SCALE, RoundingMode.HALF_UP);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onListingsChanged(ListingsChanged event) {
        if (event == null || cities == null) {
            return;
        }
        if (event.everything() || !event.branchIds().isEmpty() || !event.storeIds().isEmpty()) {
            cities.clear();
            points.clear();
        }
    }
}
