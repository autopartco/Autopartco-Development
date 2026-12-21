package com.autopartco.backend.core.organization;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.shared.persistence.StateCodes;

import lombok.AllArgsConstructor;

/**
 * Cobertura del marketplace (v2.19, {@code PLAN-cobertura-progresiva.md}): ciudades con sedes visibles y la sede
 * visible más cercana a un punto. Mismos filtros que el mapa ({@link BranchMapQueries#PUBLISHED_FROM_SQL}).
 * No expone identificadores de almacén ni coordenadas de las sedes.
 */
@Service
@AllArgsConstructor
public class CoverageQueries {

    /** Ciudad con {@code branches} sedes visibles. */
    public record CoverageCity(String city, String department, int branches) {
    }

    /** Sede visible más cercana a un punto; {@code distanceKm} con un decimal. */
    public record NearestBranch(UUID branchId, String city, String department, BigDecimal distanceKm) {
    }

    /** Sede visible con lo necesario para avisar a la lista de espera. */
    public record VisibleBranch(UUID branchId, UUID storeId, String storeName, String city, BigDecimal latitude,
            BigDecimal longitude) {
    }

    static final String VISIBLE_SQL = """
            select b.id as branch_id, s.id as store_id, s.business_name as store_name, l.city, l.latitude, l.longitude
            """ + BranchMapQueries.PUBLISHED_FROM_SQL;

    static final String CITIES_SQL = """
            select l.city, l.department, count(*) as branches
            """ + BranchMapQueries.PUBLISHED_FROM_SQL + """
              and l.city is not null and btrim(l.city) <> ''
            group by l.city, l.department
            order by branches desc, l.city, l.department
            """;

    static final String NEAREST_SQL = """
            select b.id as branch_id, l.city, l.department,
                   2 * 6371 * asin(sqrt(least(1.0,
                       power(sin(radians((l.latitude - :lat) / 2)), 2)
                       + cos(radians(:lat)) * cos(radians(l.latitude))
                         * power(sin(radians((l.longitude - :lng) / 2)), 2)))) as distance_km
            """ + BranchMapQueries.PUBLISHED_FROM_SQL + """
            order by distance_km asc, b.id
            limit 1
            """;

    private final JdbcClient jdbcClient;

    @Transactional(readOnly = true)
    public List<CoverageCity> cities() {
        return jdbcClient.sql(CITIES_SQL)
                .param("activeCode", StateCodes.ACTIVE)
                .query((rs, row) -> new CoverageCity(rs.getString("city"), rs.getString("department"),
                        rs.getInt("branches")))
                .list();
    }

    @Transactional(readOnly = true)
    public Optional<NearestBranch> nearest(BigDecimal lat, BigDecimal lng) {
        return jdbcClient.sql(NEAREST_SQL)
                .param("activeCode", StateCodes.ACTIVE)
                .param("lat", lat)
                .param("lng", lng)
                .query((rs, row) -> new NearestBranch(rs.getObject("branch_id", UUID.class), rs.getString("city"),
                        rs.getString("department"),
                        BigDecimal.valueOf(rs.getDouble("distance_km")).setScale(1, RoundingMode.HALF_UP)))
                .optional();
    }

    /** Sedes visibles entre {@code branchIds} o de los almacenes {@code storeIds}; vacío si ambos lo están. */
    @Transactional(readOnly = true)
    public List<VisibleBranch> visibleBranches(Collection<UUID> branchIds, Collection<UUID> storeIds) {
        List<String> filters = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();
        params.put("activeCode", StateCodes.ACTIVE);
        if (!branchIds.isEmpty()) {
            filters.add("b.id in (:branchIds)");
            params.put("branchIds", List.copyOf(branchIds));
        }
        if (!storeIds.isEmpty()) {
            filters.add("s.id in (:storeIds)");
            params.put("storeIds", List.copyOf(storeIds));
        }
        if (filters.isEmpty()) {
            return List.of();
        }
        return jdbcClient.sql(VISIBLE_SQL + "  and (" + String.join(" or ", filters) + ")")
                .params(params)
                .query((rs, row) -> new VisibleBranch(rs.getObject("branch_id", UUID.class),
                        rs.getObject("store_id", UUID.class), rs.getString("store_name"), rs.getString("city"),
                        rs.getBigDecimal("latitude"), rs.getBigDecimal("longitude")))
                .list();
    }
}
