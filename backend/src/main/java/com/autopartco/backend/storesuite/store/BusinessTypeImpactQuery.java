package com.autopartco.backend.storesuite.store;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.core.organization.BusinessType;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;
import com.autopartco.backend.shared.error.NotFoundException;

import lombok.AllArgsConstructor;

/**
 * Vista previa del cambio de enfoque ({@code STORE_UPDATE}). Una sola consulta: tipo actual, productos activos,
 * servicios activos y citas activas (solicitada, propuesta o confirmada) que aún no empiezan.
 */
@Service
@AllArgsConstructor
public class BusinessTypeImpactQuery {
    static final String SQL = """
            select s.business_type,
                   (select count(*) from products p
                      join states ps on ps.id = p.state_id and ps.code = 'ACTIVE'
                     where p.store_id = s.id and p.deleted_at is null) as published_products,
                   (select count(*) from store_services ss
                     where ss.store_id = s.id and ss.active) as active_services,
                   (select count(*) from service_bookings sb
                     where sb.store_id = s.id and sb.status in ('REQUESTED', 'PROPOSED', 'CONFIRMED')
                       and case when sb.status = 'PROPOSED' then coalesce(sb.proposed_starts_at, sb.starts_at)
                                else sb.starts_at end >= now()) as upcoming_bookings
            from store s
            where s.id = :storeId and s.deleted_at is null
            """;

    private final StoreAccess storeAccess;
    private final JdbcClient jdbcClient;

    @Transactional(readOnly = true)
    public BusinessTypeImpact impact(UUID storeId, String email, String to) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.STORE_UPDATE);
        BusinessType target = BusinessTypes.parse(to);
        return jdbcClient.sql(SQL)
                .param("storeId", storeId)
                .query((rs, row) -> BusinessTypeImpact.of(
                        BusinessType.orDefault(parseOrNull(rs.getString("business_type"))), target,
                        rs.getLong("published_products"), rs.getLong("active_services"),
                        rs.getLong("upcoming_bookings")))
                .optional()
                .orElseThrow(() -> new NotFoundException("STORE_NOT_FOUND", "No se encontró el almacén."));
    }

    private static BusinessType parseOrNull(String value) {
        try {
            return value == null ? null : BusinessType.valueOf(value);
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }
}
