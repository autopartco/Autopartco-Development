package com.autopartco.backend.core.catalog;

import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.autopartco.backend.core.pricing.BuyerContext;
import com.autopartco.backend.shared.cache.AppCaches;
import com.autopartco.backend.shared.cache.ResilientCacheManager;
import com.autopartco.backend.shared.cache.TypedCache;
import com.autopartco.backend.shared.events.CatalogOptionsChanged;
import com.autopartco.backend.shared.events.ListingsChanged;

import tools.jackson.core.type.TypeReference;

/**
 * Caché de lectura del catálogo público (listados publicados y opciones de filtro). Va fuera de las transacciones de
 * {@link ListingQueries} para que un acierto no abra conexión a la base. Todo va en el {@link ResilientCacheManager}
 * (copia local y Redis si está configurado). {@code catalog:listings} (30 s, por filtro de vehículo) se vacía tras
 * cualquier {@link ListingsChanged}; {@code catalog:detail} (30 s, por producto) solo pierde los productos del evento,
 * salvo que el evento no los nombre (inventario, sucursal, almacén o todo), y entonces se vacía (B9). Las opciones de
 * filtro van en {@code catalog:options} (1 h) y se vacían al cambiar categorías o fabricantes.
 * El checkout no la usa: valida con {@link ListingQueries#purchasableListings}.
 */
@Component
public class ListingCache {
    private final ListingQueries queries;
    private final TypedCache<List<ProductResponse>> published;
    private final TypedCache<ProductResponse> detail;
    /** {@code catalog:options} (1 h; Redis si está configurado). Se vacía con {@link CatalogOptionsChanged}. */
    private final TypedCache<ProductOptionsResponse> catalogOptions;

    @Autowired
    public ListingCache(ListingQueries queries, ResilientCacheManager caches) {
        this.queries = queries;
        this.published = caches.typed(AppCaches.CATALOG_LISTINGS, new TypeReference<List<ProductResponse>>() {
        }.getType());
        this.detail = caches.typed(AppCaches.CATALOG_DETAIL, ProductResponse.class);
        this.catalogOptions = caches.typed(AppCaches.CATALOG_OPTIONS, ProductOptionsResponse.class);
    }

    /** Con cachés solo locales (pruebas). */
    public ListingCache(ListingQueries queries) {
        this(queries, ResilientCacheManager.local());
    }

    public List<ProductResponse> published(VehicleFilter filter) {
        VehicleFilter key = filter == null || filter.isEmpty() ? VehicleFilter.none() : filter;
        return published.get(key(key), () -> List.copyOf(queries.publishedListings(key)));
    }

    public ProductResponse detail(UUID productId) {
        return detail.get(productId.toString(), () -> queries.publishedListing(productId));
    }

    /**
     * Listados con el precio del comprador. Solo un comprador con segmentos puede recibir un precio distinto del
     * general, así que solo él consulta sin caché; la caché nunca guarda precios personalizados.
     */
    public List<ProductResponse> published(VehicleFilter filter, BuyerContext buyer) {
        if (buyer == null || !buyer.hasSegments()) {
            return published(filter);
        }
        return queries.publishedListings(filter == null || filter.isEmpty() ? VehicleFilter.none() : filter, buyer);
    }

    /** Detalle con el precio del comprador; misma regla de caché que {@link #published(VehicleFilter, BuyerContext)}. */
    public ProductResponse detail(UUID productId, BuyerContext buyer) {
        if (buyer == null || !buyer.hasSegments()) {
            return detail(productId);
        }
        return queries.publishedListing(productId, buyer);
    }

    public ProductOptionsResponse options() {
        return catalogOptions.get("options", queries::options);
    }

    public List<ProductOptionsResponse.ManufacturerOption> manufacturers() {
        return options().manufacturers();
    }

    public List<ProductOptionsResponse.CategoryOption> categories() {
        return options().categories();
    }

    /** Tras confirmar un cambio de categorías o fabricantes. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onCatalogOptionsChanged(CatalogOptionsChanged event) {
        catalogOptions.clear();
    }

    /** Tras confirmar un cambio de listados: solo los productos afectados, salvo que el evento no los nombre. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onListingsChanged(ListingsChanged event) {
        published.clear();
        if (event.everything() || !event.inventoryIds().isEmpty() || !event.branchIds().isEmpty()
                || !event.storeIds().isEmpty()) {
            detail.clear();
            return;
        }
        event.productIds().forEach(productId -> detail.evict(productId.toString()));
    }

    private static String key(VehicleFilter filter) {
        return filter.makeId() + "|" + filter.modelId() + "|" + filter.versionId();
    }
}
