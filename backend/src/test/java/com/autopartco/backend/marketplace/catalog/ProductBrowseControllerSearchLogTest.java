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

class ProductBrowseControllerSearchLogTest {
    private final ListingQueries listingQueries = mock(ListingQueries.class);
    private final SearchLog searchLog = mock(SearchLog.class);
    private final BuyerContexts buyerContexts = mock(BuyerContexts.class);
    private final PromotionExposureRecorder exposureRecorder = mock(PromotionExposureRecorder.class);
    private final BranchService branchService = mock(BranchService.class);
    /** Por defecto el índice no está listo ({@code indexReady()=false}): se usa la consulta anterior. */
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
        when(listingQueries.publishedListings(any(), eq(buyer)))
                .thenReturn(List.of(frequentPrice, generalPrice, noPromotion));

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
        when(listingQueries.publishedListings(any())).thenReturn(List.of(
                listing("Pastillas", brakes, UUID.randomUUID(), PromotionAudience.ALL)));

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
    void filtersByTextAndCategoryAndRecordsResultCount() {
        when(listingQueries.publishedListings(any())).thenReturn(List.of(
                listing("Pastillas de freno Mazdá", brakes), listing("Filtro de aceite", UUID.randomUUID())));

        List<ProductResponse> result = controller.published(null, null, null, " PASTILLAS mazda", brakes, null, null, null, null, "sess",
                new UsernamePasswordAuthenticationToken("a@b.co", null, AuthorityUtils.NO_AUTHORITIES)).getBody();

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
        when(listingQueries.publishedListings(any())).thenReturn(List.of(listing("Filtro", brakes)));
        doThrow(new IllegalStateException("fallo")).when(searchLog).record(any());

        List<ProductResponse> result = controller.published(UUID.randomUUID(), null, null, null, null, null, null, null, null, null,
                new AnonymousAuthenticationToken("key", "anonymous",
                        AuthorityUtils.createAuthorityList("ROLE_ANONYMOUS"))).getBody();

        assertThat(result).hasSize(1);
    }

    @Test
    void anonymousIsNotAuthenticated() {
        when(listingQueries.publishedListings(any())).thenReturn(List.of());
        controller.published(null, null, null, "filtro", null, null, null, null, null, null, null);
        ArgumentCaptor<MarketplaceSearch> search = ArgumentCaptor.forClass(MarketplaceSearch.class);
        verify(searchLog).record(search.capture());
        assertThat(search.getValue().authenticated()).isFalse();
        assertThat(search.getValue().resultsCount()).isZero();
    }

    @Test
    void generalPriceIsCachedButSegmentedBuyerNeverUsesTheSharedCache() {
        when(listingQueries.publishedListings(any())).thenReturn(List.of(listing("Filtro", brakes)));
        controller.published(null, null, null, null, null, null, null, null, null, null, null);
        controller.published(null, null, null, null, null, null, null, null, null, null, null);
        verify(listingQueries, org.mockito.Mockito.times(1)).publishedListings(any());

        BuyerContext buyer = new BuyerContext(UUID.randomUUID(), Set.of("FREQUENT"), Map.of());
        when(buyerContexts.forBrowsing(any())).thenReturn(buyer);
        when(listingQueries.publishedListings(any(), eq(buyer))).thenReturn(List.of(listing("Bujía", brakes)));
        List<ProductResponse> result = controller.published(null, null, null, null, null, null, null, null, null, null,
                new UsernamePasswordAuthenticationToken("a@b.co", null, AuthorityUtils.NO_AUTHORITIES)).getBody();

        assertThat(result).extracting(ProductResponse::name).containsExactly("Bujía");
        verify(listingQueries).publishedListings(any(), eq(buyer));
    }

    @Test
    void branchFilterRunsBeforeCheapestPerProductSoTheRequestedBranchIsKept() {
        UUID store = UUID.randomUUID();
        UUID mainBranch = UUID.randomUUID();
        UUID otherBranch = UUID.randomUUID();
        UUID product = UUID.randomUUID();
        when(branchService.isInStore(store, mainBranch)).thenReturn(true);
        when(listingQueries.publishedListings(any())).thenReturn(List.of(
                inBranch(product, store, otherBranch, "5"), inBranch(product, store, mainBranch, "9")));

        List<ProductResponse> result = controller.published(null, null, null, null, null, store, mainBranch, null,
                null, null, null).getBody();

        assertThat(result).singleElement().satisfies(listing -> {
            assertThat(listing.branchId()).isEqualTo(mainBranch);
            assertThat(listing.price()).isEqualByComparingTo("9");
        });
    }

    @Test
    void withoutBranchTheCheapestListingPerProductWins() {
        UUID store = UUID.randomUUID();
        UUID product = UUID.randomUUID();
        UUID cheap = UUID.randomUUID();
        when(listingQueries.publishedListings(any())).thenReturn(List.of(
                inBranch(product, store, UUID.randomUUID(), "9"), inBranch(product, store, cheap, "5")));

        List<ProductResponse> result = controller.published(null, null, null, null, null, store, null, null, null,
                null, null).getBody();

        assertThat(result).singleElement().satisfies(listing -> assertThat(listing.branchId()).isEqualTo(cheap));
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
        verify(listingQueries, never()).publishedListings(any());
    }

    @Test
    void withIndexReadyUsesTheSearchEngineWithoutInterpretationAndKeepsTheContract() {
        UUID person = UUID.randomUUID();
        UUID promotion = UUID.randomUUID();
        UUID store = UUID.randomUUID();
        UUID branch = UUID.randomUUID();
        BuyerContext buyer = new BuyerContext(person, Set.of("FREQUENT"), Map.of());
        when(buyerContexts.forBrowsing(any())).thenReturn(buyer);
        when(branchService.isInStore(store, branch)).thenReturn(true);
        when(searchService.indexReady()).thenReturn(true);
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
    void withIndexReadyAndNoTextOrPagingReturnsTheWholeListByName() {
        when(searchService.indexReady()).thenReturn(true);
        ProductResponse hit = listing("Filtro", brakes);
        when(searchService.catalog(any(), any())).thenReturn(new SearchResult(
                List.of(new SearchResult.Hit(hit, null)), 0, SearchService.MAX_CATALOG_SIZE, 1, false, null, null));

        var response = controller.published(null, null, null, null, null, null, null, null, null, null, null);

        assertThat(response.getBody()).containsExactly(hit);
        assertThat(response.getHeaders().getFirst("X-Total-Count")).isNull();
        ArgumentCaptor<SearchQuery> query = ArgumentCaptor.forClass(SearchQuery.class);
        verify(searchService).catalog(query.capture(), any());
        assertThat(query.getValue().sort()).isEqualTo(SearchSort.NAME);
        assertThat(query.getValue().size()).isEqualTo(SearchService.MAX_CATALOG_SIZE);
    }

    private static ProductResponse inBranch(UUID product, UUID store, UUID branch, String price) {
        return new ProductResponse(product, store, branch, "Sede", "Pastillas", "SKU", null, null,
                new BigDecimal(price), new BigDecimal(price), BigDecimal.ZERO, null, 1, null, null, false, null,
                "ACTIVE", false, Map.of(), List.of(), List.of());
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
