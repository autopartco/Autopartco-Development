package com.autopartco.backend.core.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.autopartco.backend.shared.cache.ResilientCacheManager;
import com.autopartco.backend.shared.events.ListingsChanged;

/** B9: un cambio de listados vacía solo lo que toca, no todas las cachés. */
class ListingCacheTest {
    private static final UUID PRODUCT_A = UUID.randomUUID();
    private static final UUID PRODUCT_B = UUID.randomUUID();

    private final ListingQueries queries = mock(ListingQueries.class);
    private final ListingCache cache = new ListingCache(queries, ResilientCacheManager.local());

    @Test
    void editingProductAKeepsTheDetailOfProductB() {
        load();

        cache.onListingsChanged(ListingsChanged.ofProduct(PRODUCT_A));
        load();

        verify(queries, times(2)).publishedListing(PRODUCT_A);
        verify(queries, times(2)).publishedListings(VehicleFilter.none());
        verify(queries, times(1)).publishedListing(PRODUCT_B);
    }

    @Test
    void anEventWithoutProductsClearsEveryDetail() {
        load();

        cache.onListingsChanged(new ListingsChanged(Set.of(), Set.of(), Set.of(), Set.of(UUID.randomUUID()), false));
        load();

        verify(queries, times(2)).publishedListing(PRODUCT_A);
        verify(queries, times(2)).publishedListing(PRODUCT_B);
    }

    @Test
    void catalogOptionsSurviveListingChanges() {
        when(queries.options()).thenReturn(new ProductOptionsResponse(List.of(), List.of()));
        assertThat(cache.options()).isNotNull();

        cache.onListingsChanged(ListingsChanged.ofEverything());
        cache.options();

        verify(queries, times(1)).options();
    }

    ListingCacheTest() {
        when(queries.publishedListing(PRODUCT_A)).thenReturn(listing(PRODUCT_A));
        when(queries.publishedListing(PRODUCT_B)).thenReturn(listing(PRODUCT_B));
        when(queries.publishedListings(VehicleFilter.none())).thenReturn(List.of(listing(PRODUCT_A)));
    }

    private static ProductResponse listing(UUID productId) {
        return new ProductResponse(productId, UUID.randomUUID(), UUID.randomUUID(), "Sede", "Repuesto", "BP-1", null,
                null, new BigDecimal("1000.00"), new BigDecimal("1000.00"), null, null, 10, null, null, false, null,
                "ACTIVE", false, Map.of(), List.of(), List.of());
    }

    private void load() {
        cache.detail(PRODUCT_A);
        cache.detail(PRODUCT_B);
        cache.published(VehicleFilter.none());
    }
}
