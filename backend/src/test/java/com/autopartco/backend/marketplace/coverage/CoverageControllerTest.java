package com.autopartco.backend.marketplace.coverage;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.autopartco.backend.core.organization.CoverageQueries;
import com.autopartco.backend.core.organization.CoverageQueries.CoverageCity;
import com.autopartco.backend.core.organization.CoverageQueries.NearestBranch;
import com.autopartco.backend.shared.error.GlobalExceptionHandler;

class CoverageControllerTest {
    private static final String URL = "/api/v1/marketplace/coverage";
    private static final CoverageCity CARTAGENA = new CoverageCity("Cartagena", "Bolívar", 12);

    private final CoverageQueries queries = mock(CoverageQueries.class);
    private final CoverageWaitlist waitlist = mock(CoverageWaitlist.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        when(queries.cities()).thenReturn(List.of(CARTAGENA, new CoverageCity("Barranquilla", "Atlántico", 3)));
        mvc = MockMvcBuilders
                .standaloneSetup(new CoverageController(new CoverageService(queries, 30), waitlist, Clock.systemUTC()))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    private static NearestBranch nearest(String km) {
        return new NearestBranch(UUID.randomUUID(), "Cartagena", "Bolívar", new BigDecimal(km));
    }

    @Test
    void withoutPointReturnsOnlyCities() throws Exception {
        mvc.perform(get(URL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.radiusKm").value(30))
                .andExpect(jsonPath("$.cities[0].city").value("Cartagena"))
                .andExpect(jsonPath("$.cities[0].department").value("Bolívar"))
                .andExpect(jsonPath("$.cities[0].branches").value(12))
                .andExpect(jsonPath("$.cities[1].city").value("Barranquilla"))
                .andExpect(jsonPath("$.point").isEmpty());
        verify(queries, never()).nearest(any(), any());
    }

    @Test
    void pointWithinRadiusIsCovered() throws Exception {
        when(queries.nearest(new BigDecimal("10.39"), new BigDecimal("-75.48")))
                .thenReturn(Optional.of(nearest("4.2")));

        mvc.perform(get(URL + "?lat=10.3910&lng=-75.4794"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.point.covered").value(true))
                .andExpect(jsonPath("$.point.nearest.city").value("Cartagena"))
                .andExpect(jsonPath("$.point.nearest.distanceKm").value(4.2))
                .andExpect(jsonPath("$.point.nearest.branchId").doesNotExist());
    }

    @Test
    void radiusIsInclusive() throws Exception {
        when(queries.nearest(any(), any())).thenReturn(Optional.of(nearest("30.0")));

        mvc.perform(get(URL + "?lat=10.6&lng=-75.3"))
                .andExpect(jsonPath("$.point.covered").value(true));
    }

    @Test
    void farPointIsNotCoveredAndNamesTheNearestCity() throws Exception {
        when(queries.nearest(new BigDecimal("8.75"), new BigDecimal("-75.88")))
                .thenReturn(Optional.of(nearest("214.3")));

        mvc.perform(get(URL + "?lat=8.75&lng=-75.88"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.point.covered").value(false))
                .andExpect(jsonPath("$.point.nearest.city").value("Cartagena"))
                .andExpect(jsonPath("$.point.nearest.distanceKm").value(214.3));
    }

    @Test
    void withoutBranchesNearestIsNull() throws Exception {
        when(queries.cities()).thenReturn(List.of());
        when(queries.nearest(any(), any())).thenReturn(Optional.empty());

        mvc.perform(get(URL + "?lat=4.61&lng=-74.08"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cities").isEmpty())
                .andExpect(jsonPath("$.point.covered").value(false))
                .andExpect(jsonPath("$.point.nearest").isEmpty());
    }

    @Test
    void pointOutsideColombiaIsRejected() throws Exception {
        mvc.perform(get(URL + "?lat=40.4&lng=-3.7"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("COVERAGE_POINT_OUTSIDE"));
        verify(queries, never()).nearest(any(), any());
    }

    @Test
    void halfAPointIsRejected() throws Exception {
        mvc.perform(get(URL + "?lat=10.39"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("COVERAGE_POINT_INCOMPLETE"));
    }

    @Test
    void rateLimitedAfterSixtyRequestsPerMinute() throws Exception {
        for (int i = 0; i < 60; i++) {
            mvc.perform(get(URL)).andExpect(status().isOk());
        }
        mvc.perform(get(URL))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("COVERAGE_RATE_LIMITED"));
    }

    @Test
    void joinAnswers202AndDelegates() throws Exception {
        mvc.perform(post(URL + "/waitlist").contentType(MediaType.APPLICATION_JSON).content("""
                {"email":"a@b.co","placeLabel":"Montería, Córdoba","latitude":8.75,"longitude":-75.88,
                 "consent":true,"consentVersion":"2026-12"}"""))
                .andExpect(status().isAccepted());
        verify(waitlist).join(any());
    }

    @Test
    void joinIsLimitedToFivePerHour() throws Exception {
        for (int i = 0; i < 5; i++) {
            mvc.perform(post(URL + "/waitlist").contentType(MediaType.APPLICATION_JSON).content("{}"))
                    .andExpect(status().isAccepted());
        }
        mvc.perform(post(URL + "/waitlist").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("WAITLIST_RATE_LIMITED"));
    }

    @Test
    void unsubscribeAlways204AndIgnoresInvalidTokens() throws Exception {
        UUID token = UUID.randomUUID();
        mvc.perform(post(URL + "/waitlist/unsubscribe").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"" + token + "\"}"))
                .andExpect(status().isNoContent());
        verify(waitlist).unsubscribe(token);

        mvc.perform(post(URL + "/waitlist/unsubscribe").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"no-es-uuid\"}"))
                .andExpect(status().isNoContent());
        verify(waitlist).unsubscribe(null);
    }
}
