package com.autopartco.backend.marketplace.coverage;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.autopartco.backend.core.organization.CoverageQueries.CoverageCity;
import com.autopartco.backend.core.organization.CoverageQueries.NearestBranch;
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
 */
@RestController
@RequestMapping(ApiPaths.MARKETPLACE + "/coverage")
public class CoverageController {

    public record CoverageResponse(int radiusKm, List<CityView> cities, PointView point) {
    }

    public record CityView(String city, String department, int branches) {
    }

    public record PointView(boolean covered, NearestView nearest) {
    }

    public record NearestView(String city, String department, BigDecimal distanceKm) {
    }

    private final CoverageService coverage;
    private final SlidingWindowRateLimiter rateLimiter;

    @Autowired
    public CoverageController(CoverageService coverage, RateLimiters rateLimiters) {
        this.coverage = coverage;
        this.rateLimiter = rateLimiters.create("coverage", "COVERAGE_RATE_LIMITED", 60, Duration.ofMinutes(1));
    }

    CoverageController(CoverageService coverage, Clock clock) {
        this(coverage, RateLimiters.inMemory(clock));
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
