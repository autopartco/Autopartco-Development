package com.autopartco.backend.storesuite.products;

import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.core.catalog.ListingQueries;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;
import com.autopartco.backend.core.organization.StoreService;

import lombok.AllArgsConstructor;

/** Lista los productos (por sucursal) del almacén, siempre por páginas (B10). Requiere {@code PRODUCT_READ}. */
@Service
@AllArgsConstructor
public class ListStoreProducts {
    private final StoreAccess storeAccess;
    private final StoreService storeService;
    private final ListingQueries listingQueries;

    @Transactional(readOnly = true)
    public ListingQueries.StoreListingsPage executePage(UUID storeId, String email, int page, int size) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.PRODUCT_READ);
        storeService.requireExists(storeId);
        return listingQueries.storeListingsPage(storeId, page, size);
    }
}
