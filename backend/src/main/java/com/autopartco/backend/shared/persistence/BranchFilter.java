package com.autopartco.backend.shared.persistence;

import java.util.List;
import java.util.UUID;

/**
 * Filtro de sucursales para una consulta: {@code all} = todo el almacén; si no, solo {@code ids} (nunca vacío). En SQL:
 * {@code (:allBranches OR x.branch_id IN (:branchIds))} con {@link #sqlList()}.
 */
public record BranchFilter(boolean all, List<UUID> ids) {
    public static final BranchFilter ALL = new BranchFilter(true, List.of());

    public BranchFilter {
        ids = List.copyOf(ids);
        if (!all && ids.isEmpty()) {
            throw new IllegalArgumentException("Un filtro limitado necesita al menos una sucursal.");
        }
    }

    public static BranchFilter only(UUID branchId) {
        return new BranchFilter(false, List.of(branchId));
    }

    /**
     * Ids para {@code IN (:branchIds)} con parámetros con nombre; con {@code all}, una lista con un nulo (no coincide
     * con nada, y la consulta lo ignora por {@code :allBranches}).
     */
    public List<UUID> sqlList() {
        return all ? java.util.Collections.singletonList(null) : ids;
    }

    /** Ids para {@code = ANY(?)}; con {@code all} un arreglo de un id nulo, que no coincide con nada. */
    public UUID[] sqlIds() {
        return all ? new UUID[] {null} : ids.toArray(UUID[]::new);
    }

    public boolean includes(UUID branchId) {
        return all || ids.contains(branchId);
    }
}
