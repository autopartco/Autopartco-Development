package com.autopartco.backend.marketplace.coverage;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.jspecify.annotations.Nullable;

import com.autopartco.backend.core.organization.CoverageQueries.CoverageCity;
import com.autopartco.backend.core.organization.CoverageQueries.NearestBranch;
import com.autopartco.backend.marketplace.coverage.CoverageWaitlist.JoinRequest;
import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.location.ColombiaBounds;
import com.autopartco.backend.shared.web.ApiPaths;
import com.autopartco.backend.shared.web.ClientIp;
import com.autopartco.backend.shared.web.RateLimiters;
import com.autopartco.backend.shared.web.SlidingWindowRateLimiter;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Cobertura del marketplace (público, v2.19). Sin punto: solo las ciudades con sedes. Con {@code lat}/{@code lng}
 * (ambos, dentro de Colombia): si hay una sede visible a {@code radiusKm} o menos y cuál es la más cercana. Límite: 60
 * por IP y minuto, como el mapa.
 *
 * <p>Lista de espera: {@code POST /waitlist} (5 por IP y hora) responde siempre 202 si los datos son válidos, sin
 * revelar si el correo ya estaba; {@code POST /waitlist/unsubscribe} (30 por IP y minuto) responde siempre 204. La baja
 * es un POST: un GET (el enlace del correo, prefetch de clientes de correo) nunca borra datos.
 */
@RestController
@RequestMapping(ApiPaths.MARKETPLACE + "/coverage")
public class CoverageController {

    public record CoverageResponse(int radiusKm, List<CityView> cities, @Nullable PointView point) {
    }

    public record CityView(String city, String department, int branches) {
    }

    public record PointView(boolean covered, @Nullable NearestView nearest) {
    }

    public record NearestView(String city, String department, BigDecimal distanceKm) {
    }

    public record UnsubscribeRequest(String token) {
    }

    private final CoverageService coverage;
    private final CoverageWaitlist waitlist;
    private final SlidingWindowRateLimiter rateLimiter;
    private final SlidingWindowRateLimiter joinLimiter;
    private final SlidingWindowRateLimiter unsubscribeLimiter;

    @Autowired
    public CoverageController(CoverageService coverage, CoverageWaitlist waitlist, RateLimiters rateLimiters) {
        this.coverage = coverage;
        this.waitlist = waitlist;
        this.rateLimiter = rateLimiters.create("coverage", "COVERAGE_RATE_LIMITED", 60, Duration.ofMinutes(1));
        this.joinLimiter = rateLimiters.create("coverage-waitlist", "WAITLIST_RATE_LIMITED", 5, Duration.ofHours(1));
        this.unsubscribeLimiter = rateLimiters.create("coverage-unsubscribe", "WAITLIST_RATE_LIMITED", 30,
                Duration.ofMinutes(1));
    }

    CoverageController(CoverageService coverage, CoverageWaitlist waitlist, Clock clock) {
        this(coverage, waitlist, RateLimiters.inMemory(clock));
    }

    @PostMapping("/waitlist")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void join(HttpServletRequest http, @RequestBody(required = false) JoinRequest request) {
        joinLimiter.acquire(ClientIp.of(http));
        waitlist.join(request);
    }

    @PostMapping("/waitlist/unsubscribe")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unsubscribe(HttpServletRequest http, @RequestBody(required = false) UnsubscribeRequest request) {
        unsubscribeLimiter.acquire(ClientIp.of(http));
        waitlist.unsubscribe(parseToken(request == null ? null : request.token()));
    }

    private static UUID parseToken(String token) {
        try {
            return token == null ? null : UUID.fromString(token.strip());
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }

    @GetMapping
    public CoverageResponse coverage(HttpServletRequest http, @RequestParam(required = false) BigDecimal lat,
            @RequestParam(required = false) BigDecimal lng) {
        rateLimiter.acquire(ClientIp.of(http));
        if ((lat == null) != (lng == null)) {
            throw new BadRequestException("COVERAGE_POINT_INCOMPLETE", "Envía lat y lng juntos o ninguno.");
        }
        if (lat != null && !ColombiaBounds.contains(lat, lng)) {
            throw new BadRequestException("COVERAGE_POINT_OUTSIDE", "La ubicación está fuera de Colombia.");
        }
        List<CityView> cities = coverage.cities().stream()
                .map(CoverageController::view)
                .toList();
        PointView point = null;
        if (lat != null) {
            NearestBranch nearest = coverage.nearest(lat, lng).orElse(null);
            point = new PointView(coverage.covers(nearest), nearest == null ? null
                    : new NearestView(nearest.city(), nearest.department(), nearest.distanceKm()));
        }
        return new CoverageResponse(coverage.radiusKm(), cities, point);
    }

    private static CityView view(CoverageCity city) {
        return new CityView(city.city(), city.department(), city.branches());
    }
}
