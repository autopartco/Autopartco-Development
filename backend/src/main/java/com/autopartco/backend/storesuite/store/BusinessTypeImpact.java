package com.autopartco.backend.storesuite.store;

import com.autopartco.backend.core.organization.BusinessType;

/**
 * Qué pasaría al cambiar el enfoque del almacén. El cambio no toca productos, servicios ni citas: las cifras son
 * informativas. {@code profileIncomplete}: el nuevo enfoque exige productos y no hay ninguno publicado.
 * {@code recommendBoth}: hay productos publicados y servicios activos, y se elige un enfoque único.
 */
public record BusinessTypeImpact(
        BusinessType from,
        BusinessType to,
        long publishedProducts,
        long activeServices,
        long upcomingBookings,
        boolean profileIncomplete,
        boolean recommendBoth
) {
    static BusinessTypeImpact of(BusinessType from, BusinessType to, long publishedProducts, long activeServices,
            long upcomingBookings) {
        return new BusinessTypeImpact(from, to, publishedProducts, activeServices, upcomingBookings,
                to.requiresProducts() && publishedProducts == 0,
                to != BusinessType.BOTH && publishedProducts > 0 && activeServices > 0);
    }
}
