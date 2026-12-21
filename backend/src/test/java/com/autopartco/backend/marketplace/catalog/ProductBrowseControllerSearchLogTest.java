package com.autopartco.backend.marketplace.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;

import com.autopartco.backend.core.analytics.MarketplaceSearch;
import com.autopartco.backend.core.analytics.SearchLog;
import com.autopartco.backend.core.catalog.ListingCache;
import com.autopartco.backend.core.catalog.ListingQueries;
import com.autopartco.backend.core.catalog.ProductResponse;
import com.autopartco.backend.core.organization.BranchService;
import com.autopartco.backend.core.pricing.BuyerContext;
import com.autopartco.backend.core.pricing.PromotionAudience;
import com.autopartco.backend.core.pricing.PromotionExposureRecorder;
import com.autopartco.backend.core.search.SearchQuery;
import com.autopartco.backend.core.search.SearchResult;
import com.autopartco.backend.core.search.SearchService;
import com.autopartco.backend.core.search.SearchSort;
import com.autopartco.backend.marketplace.benefits.BuyerContexts;
import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.web.Paging;

class ProductBrowseControllerSearchLogTest {
    private final ListingQueries listingQueries = mock(ListingQueries.class);
    private final SearchLog searchLog = mock(SearchLog.class);
    private final BuyerContexts buyerContexts = mock(BuyerContexts.class);
    private final PromotionExposureRecorder exposureRecorder = mock(PromotionExposureRecorder.class);
    private final BranchService branchService = mock(BranchService.class);
    /** El listado siempre sale del motor de búsqueda (B10: sin la consulta anterior en memoria). */
    private final SearchService searchService = mock(SearchService.class);
    private final ProductBrowseController controller =
            new ProductBrowseController(new ListingCache(listingQueries), searchLog, buyerContexts, exposureRecorder,
                    branchService, searchService);
    private final UUID brakes = UUID.randomUUID();

    @BeforeEach
    void anonymousByDefault() {
        when(buyerContexts.forBrowsing(any())).thenReturn(BuyerContext.anonymous());
    }

    @Test
    void authenticatedBuyerSeesItsPriceAndAudienceWinsAreRecordedAsExposures() {
        UUID person = UUID.randomUUID();
        UUID promotion = UUID.randomUUID();
        BuyerContext buyer = new BuyerContext(person, Set.of("FREQUENT"), Map.of());
        when(buyerContexts.forBrowsing(any())).thenReturn(buyer);
        ProductResponse frequentPrice = listing("Pastillas", brakes, promotion, PromotionAudience.PLATFORM_FREQUENT);
        ProductResponse generalPrice = listing("Filtro", brakes, UUID.randomUUID(), PromotionAudience.ALL);
        ProductResponse noPromotion = listing("Bujía", brakes);
        engineReturns(frequentPrice, generalPrice, noPromotion);

        List<ProductResponse> result = controller.published(null, null, null, null, null, null, null, null, null, null,
                new UsernamePasswordAuthenticationToken("a@b.co", null, AuthorityUtils.NO_AUTHORITIES)).getBody();

        assertThat(result).hasSize(3);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Collection<PromotionExposureRecorder.Exposure>> exposures =
                ArgumentCaptor.forClass(Collection.class);
        verify(exposureRecorder).record(eq(person), exposures.capture());
        assertThat(exposures.getValue())
                .containsExactly(new PromotionExposureRecorder.Exposure(promotion, frequentPrice.id()));
    }

    @Test
    void anonymousBuyerNeverRecordsExposures() {
        engineReturns(listing("Pastillas", brakes, UUID.randomUUID(), PromotionAudience.ALL));

        controller.published(null, null, null, null, null, null, null, null, null, null, null);

        verify(exposureRecorder, never()).record(any(), any());
    }

    @Test
    void exposureFailureDoesNotBreakTheDetail() {
        UUID productId = UUID.randomUUID();
        BuyerContext buyer = new BuyerContext(UUID.randomUUID(), Set.of(), Map.of(UUID.randomUUID(), Set.of("FREQUENT")));
        when(buyerContexts.forBrowsing(any())).thenReturn(buyer);
        ProductResponse detail = listing("Pastillas", brakes, UUID.randomUUID(), PromotionAudience.STORE_FREQUENT);
        when(listingQueries.publishedListing(productId, buyer)).thenReturn(detail);
        doThrow(new IllegalStateException("fallo")).when(exposureRecorder).record(any(), any());

        assertThat(controller.detail(productId,
                new UsernamePasswordAuthenticationToken("a@b.co", null, AuthorityUtils.NO_AUTHORITIES)))
                .isEqualTo(detail);
    }

    @Test
    void recordsTheSearchWithTheEngineTotal() {
        engineReturns(listing("Pastillas de freno Mazdá", brakes));

        List<ProductResponse> result = controller.published(null, null, null, " PASTILLAS mazda", brakes, null, null,
                null, null, "sess", new UsernamePasswordAuthenticationToken("a@b.co", null,
                        AuthorityUtils.NO_AUTHORITIES)).getBody();

        assertThat(result).extracting(ProductResponse::name).containsExactly("Pastillas de freno Mazdá");
        ArgumentCaptor<MarketplaceSearch> search = ArgumentCaptor.forClass(MarketplaceSearch.class);
        verify(searchLog).record(search.capture());
        assertThat(search.getValue().resultsCount()).isEqualTo(1);
        assertThat(search.getValue().authenticated()).isTrue();
        assertThat(search.getValue().sessionId()).isEqualTo("sess");
        assertThat(search.getValue().categoryId()).isEqualTo(brakes);
    }

    @Test
    void searchLogFailureDoesNotBreakTheCatalog() {
        engineReturns(listing("Filtro", brakes));
        doThrow(new IllegalStateException("fallo")).when(searchLog).record(any());

        List<ProductResponse> result = controller.published(UUID.randomUUID(), null, null, null, null, null, null, null, null, null,
                new AnonymousAuthenticationToken("key", "anonymous",
                        AuthorityUtils.createAuthorityList("ROLE_ANONYMOUS"))).getBody();

        assertThat(result).hasSize(1);
    }

    @Test
    void anonymousIsNotAuthenticated() {
        engineReturns();
        controller.published(null, null, null, "filtro", null, null, null, null, null, null, null);
        ArgumentCaptor<MarketplaceSearch> search = ArgumentCaptor.forClass(MarketplaceSearch.class);
        verify(searchLog).record(search.capture());
        assertThat(search.getValue().authenticated()).isFalse();
        assertThat(search.getValue().resultsCount()).isZero();
    }

    @Test
    void branchOfAnotherStoreOrWithoutStoreIsRejected() {
        UUID store = UUID.randomUUID();
        UUID foreignBranch = UUID.randomUUID();
        when(branchService.isInStore(store, foreignBranch)).thenReturn(false);

        assertThatThrownBy(() -> controller.published(null, null, null, null, null, store, foreignBranch, null, null,
                null, null)).isInstanceOfSatisfying(BadRequestException.class,
                        error -> assertThat(error.getCode()).isEqualTo("BRANCH_NOT_IN_STORE"));
        assertThatThrownBy(() -> controller.published(null, null, null, null, null, null, foreignBranch, null, null,
                null, null)).isInstanceOf(BadRequestException.class);
        verify(searchService, never()).catalog(any(), any());
    }

    @Test
    void usesTheSearchEngineWithoutInterpretationAndKeepsTheContract() {
        UUID person = UUID.randomUUID();
        UUID promotion = UUID.randomUUID();
        UUID store = UUID.randomUUID();
        UUID branch = UUID.randomUUID();
        BuyerContext buyer = new BuyerContext(person, Set.of("FREQUENT"), Map.of());
        when(buyerContexts.forBrowsing(any())).thenReturn(buyer);
        when(branchService.isInStore(store, branch)).thenReturn(true);
        ProductResponse hit = listing("Pastillas", brakes, promotion, PromotionAudience.PLATFORM_FREQUENT);
        when(searchService.catalog(any(), eq(buyer))).thenReturn(new SearchResult(
                List.of(new SearchResult.Hit(hit, null)), 1, 1, 7, false, null, null));

        var response = controller.published(null, null, null, "pastillas", brakes, store, branch, 1, 1, "sess",
                new UsernamePasswordAuthenticationToken("a@b.co", null, AuthorityUtils.NO_AUTHORITIES));

        assertThat(response.getBody()).containsExactly(hit);
        assertThat(response.getHeaders().getFirst("X-Total-Count")).isEqualTo("7");
        ArgumentCaptor<SearchQuery> query = ArgumentCaptor.forClass(SearchQuery.class);
        verify(searchService).catalog(query.capture(), eq(buyer));
        assertThat(query.getValue().interpret()).isFalse();
        assertThat(query.getValue().facets()).isFalse();
        assertThat(query.getValue().sort()).isEqualTo(SearchSort.RELEVANCE);
        assertThat(query.getValue().branchId()).isEqualTo(branch);
        assertThat(query.getValue().storeId()).isEqualTo(store);
        assertThat(query.getValue().categoryId()).isEqualTo(brakes);
        assertThat(query.getValue().page()).isEqualTo(1);
        assertThat(query.getValue().size()).isEqualTo(1);
        verify(listingQueries, never()).publishedListings(any(), any());
        ArgumentCaptor<MarketplaceSearch> search = ArgumentCaptor.forClass(MarketplaceSearch.class);
        verify(searchLog).record(search.capture());
        assertThat(search.getValue().resultsCount()).isEqualTo(7);
        verify(exposureRecorder).record(eq(person), any());
    }

    @Test
    void withoutPagingReturnsTheFirstPageOfTheMaximumSizeByName() {
        ProductResponse hit = listing("Filtro", brakes);
        when(searchService.catalog(any(), any())).thenReturn(new SearchResult(
                List.of(new SearchResult.Hit(hit, null)), 0, Paging.MAX_SIZE, 250, false, null, null));

        var response = controller.published(null, null, null, null, null, null, null, null, null, null, null);

        assertThat(response.getBody()).containsExactly(hit);
        assertThat(response.getHeaders().getFirst("X-Total-Count")).isEqualTo("250");
        assertThat(response.getHeaders().getFirst("X-Total-Pages")).isEqualTo("3");
        ArgumentCaptor<SearchQuery> query = ArgumentCaptor.forClass(SearchQuery.class);
        verify(searchService).catalog(query.capture(), any());
        assertThat(query.getValue().sort()).isEqualTo(SearchSort.NAME);
        assertThat(query.getValue().page()).isZero();
        assertThat(query.getValue().size()).isEqualTo(Paging.MAX_SIZE);
    }

    private void engineReturns(ProductResponse... listings) {
        when(searchService.catalog(any(), any())).thenReturn(new SearchResult(
                java.util.Arrays.stream(listings).map(listing -> new SearchResult.Hit(listing, null)).toList(), 0,
                Paging.MAX_SIZE, listings.length, false, null, null));
    }

    private static ProductResponse listing(String name, UUID categoryId) {
        return new ProductResponse(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), "Sede", name, "SKU",
                null, null, BigDecimal.TEN, BigDecimal.TEN, BigDecimal.ZERO, null, 1, null, null, false, categoryId,
                "ACTIVE", false, Map.of(), List.of(), List.of());
    }

    private static ProductResponse listing(String name, UUID categoryId, UUID promotionId,
                                           PromotionAudience audience) {
        return new ProductResponse(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), "Sede", name, "SKU",
                null, null, BigDecimal.TEN, BigDecimal.ONE, new BigDecimal("9"), "Promo", 1, null, null, false,
                categoryId, "ACTIVE", false, Map.of(), List.of(), List.of(), promotionId, audience);
    }
}
