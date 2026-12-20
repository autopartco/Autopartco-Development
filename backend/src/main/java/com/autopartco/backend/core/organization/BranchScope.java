package com.autopartco.backend.core.organization;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.error.ForbiddenException;
import com.autopartco.backend.shared.persistence.BranchFilter;

/**
 * Sucursales que una cuenta puede ver y operar en un almacén (S7, {@code PLAN-alcance-por-sucursal.md}). Dueño y
 * Administrador: todo el almacén. El resto de roles: solo sus sucursales asignadas; sin ninguna, nada por sucursal.
 * Lo calcula {@link StoreAccess#branchScope}; los casos de uso lo aplican en sus consultas.
 */
public sealed interface BranchScope {

    record StoreWide() implements BranchScope {
    }

    record Branches(Set<UUID> ids) implements BranchScope {
        public Branches {
            ids = Set.copyOf(ids);
        }
    }

    BranchScope STORE_WIDE = new StoreWide();

    default boolean storeWide() {
        return this instanceof StoreWide;
    }

    default boolean allows(UUID branchId) {
        return switch (this) {
            case StoreWide ignored -> true;
            case Branches branches -> branchId != null && branches.ids().contains(branchId);
        };
    }

    /**
     * Filtro para una consulta con {@code branchId} opcional. Sin {@code branchId}: todo el almacén o las sucursales
     * asignadas. Con {@code branchId}: esa sucursal si está en el alcance.
     *
     * @throws ForbiddenException {@code NO_BRANCH_ASSIGNED} si no tiene sucursales; {@code BRANCH_OUT_OF_SCOPE} si
     *                            pide una que no es suya
     */
    default BranchFilter filter(UUID requestedBranchId) {
        if (this instanceof Branches branches && branches.ids().isEmpty()) {
            throw noBranchAssigned();
        }
        if (requestedBranchId != null) {
            if (!allows(requestedBranchId)) {
                throw new ForbiddenException("BRANCH_OUT_OF_SCOPE", "No tienes acceso a esa sucursal.");
            }
            return BranchFilter.only(requestedBranchId);
        }
        return switch (this) {
            case StoreWide ignored -> BranchFilter.ALL;
            case Branches branches -> new BranchFilter(false, List.copyOf(branches.ids()));
        };
    }

    /**
     * Una sola sucursal (o todo el almacén) para reportes que no combinan varias: Dueño o Administrador, la pedida o
     * {@code null}; el resto, la pedida si es suya, o su única sucursal si no pide ninguna.
     *
     * @throws ForbiddenException  {@code NO_BRANCH_ASSIGNED} o {@code BRANCH_OUT_OF_SCOPE}
     * @throws BadRequestException {@code BRANCH_REQUIRED} si tiene varias sucursales y no eligió una
     */
    default UUID single(UUID requestedBranchId) {
        BranchFilter filter = filter(requestedBranchId);
        if (filter.all()) {
            return null;
        }
        if (filter.ids().size() > 1) {
            throw new BadRequestException("BRANCH_REQUIRED", "Elige una de tus sucursales.");
        }
        return filter.ids().getFirst();
    }

    /** Para reportes sin dimensión de sucursal (clientes, visibilidad…): solo Dueño o Administrador. */
    default void requireStoreWide() {
        if (!storeWide()) {
            throw new ForbiddenException("STORE_WIDE_REQUIRED",
                    "Este reporte es de todo el almacén: lo ven el dueño y los administradores.");
        }
    }

    private static ForbiddenException noBranchAssigned() {
        return new ForbiddenException("NO_BRANCH_ASSIGNED",
                "Aún no tienes sucursales asignadas. Pide a tu administrador que te asigne una.");
    }
}
