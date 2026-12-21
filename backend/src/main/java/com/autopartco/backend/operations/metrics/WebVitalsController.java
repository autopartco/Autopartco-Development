package com.autopartco.backend.operations.metrics;

import java.io.IOException;
import java.io.InputStream;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.web.ApiPaths;
import com.autopartco.backend.shared.web.ClientIp;
import com.autopartco.backend.shared.web.RateLimiters;
import com.autopartco.backend.shared.web.SlidingWindowRateLimiter;

import jakarta.servlet.http.HttpServletRequest;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * {@code POST /rum} (público): Web Vitals de una visita, muestreadas en el navegador (10 %) y enviadas con
 * {@code sendBeacon} como {@code text/plain} (petición simple, sin preflight CORS). El límite por IP
 * ({@value #PER_MINUTE}/min, 429 {@code RUM_RATE_LIMITED}) se aplica antes de leer el cuerpo, que se lee como mucho
 * hasta {@value #MAX_BODY_BYTES} bytes aunque no traiga {@code Content-Length}. La ruta debe ser una plantilla: cada
 * segmento es {@code :param} o un literal de minúsculas y guiones, sin dígitos, así que nunca guarda ids ni números;
 * cada IP aporta como mucho {@value #ROUTES_PER_IP_PER_DAY} rutas distintas por día. Responde 204; lo agrega
 * {@link WebVitalsRecorder}. No recibe ni guarda datos personales.
 */
@RestController
public class WebVitalsController {
    public static final String PATH = ApiPaths.BASE + "/rum";
    static final int PER_MINUTE = 60;
    static final int MAX_BODY_BYTES = 2_048;
    static final int ROUTES_PER_IP_PER_DAY = 30;
    private static final int MAX_TRACKED_IPS = 50_000;
    static final Pattern ROUTE = Pattern.compile("/|(/(:[A-Za-z][A-Za-z0-9]{0,30}|[a-z][a-z-]{0,40})){1,8}");
    private static final Set<String> DEVICES = Set.of("mobile", "tablet", "desktop");
    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");

    private final WebVitalsRecorder recorder;
    private final SlidingWindowRateLimiter limiter;
    private final ObjectMapper json = new ObjectMapper();
    private final Clock clock;
    private volatile LocalDate routesDay;
    private final Map<String, Set<String>> routesByIp = new ConcurrentHashMap<>();

    @Autowired
    public WebVitalsController(WebVitalsRecorder recorder, RateLimiters rateLimiters) {
        this(recorder, rateLimiters, Clock.systemUTC());
    }

    WebVitalsController(WebVitalsRecorder recorder, Clock clock) {
        this(recorder, RateLimiters.inMemory(clock), clock);
    }

    private WebVitalsController(WebVitalsRecorder recorder, RateLimiters rateLimiters, Clock clock) {
        this.recorder = recorder;
        this.limiter = rateLimiters.create("rum", "RUM_RATE_LIMITED", PER_MINUTE, Duration.ofMinutes(1));
        this.clock = clock;
    }

    @PostMapping(PATH)
    public ResponseEntity<Void> collect(HttpServletRequest http) throws IOException {
        String ip = ClientIp.of(http);
        limiter.acquire(ip);
        JsonNode body = parse(http);
        String route = text(body, "route");
        String device = text(body, "device");
        JsonNode metrics = body.get("metrics");
        if (route == null || !ROUTE.matcher(route).matches() || device == null || !DEVICES.contains(device)
                || metrics == null || !metrics.isObject()) {
            throw invalid();
        }
        if (!allowRoute(ip, route)) {
            return ResponseEntity.noContent().build(); // la IP ya aportó demasiadas rutas hoy: se descarta sin error
        }
        Map<String, Double> values = new HashMap<>();
        for (String metric : WebVitalsBuckets.MAX_VALUE.keySet()) {
            JsonNode value = metrics.get(metric);
            if (value != null && value.isNumber()) {
                values.put(metric, value.asDouble());
            }
        }
        recorder.record(route, device, values);
        return ResponseEntity.noContent().build();
    }

    private JsonNode parse(HttpServletRequest http) throws IOException {
        if (http.getContentLengthLong() > MAX_BODY_BYTES) {
            throw tooLarge();
        }
        byte[] bytes;
        try (InputStream in = http.getInputStream()) {
            bytes = in.readNBytes(MAX_BODY_BYTES + 1);
        }
        if (bytes.length > MAX_BODY_BYTES) {
            throw tooLarge();
        }
        try {
            JsonNode node = json.readTree(bytes);
            if (node == null || !node.isObject()) {
                throw invalid();
            }
            return node;
        } catch (RuntimeException e) {
            if (e instanceof BadRequestException bad) {
                throw bad;
            }
            throw invalid();
        }
    }

    private boolean allowRoute(String ip, String route) {
        LocalDate today = LocalDate.now(clock.withZone(BOGOTA));
        if (!today.equals(routesDay)) {
            routesByIp.clear();
            routesDay = today;
        }
        Set<String> routes = routesByIp.get(ip);
        if (routes == null) {
            if (routesByIp.size() >= MAX_TRACKED_IPS) {
                return false;
            }
            routes = routesByIp.computeIfAbsent(ip, k -> ConcurrentHashMap.newKeySet());
        }
        if (routes.contains(route)) {
            return true;
        }
        synchronized (routes) {
            if (routes.size() >= ROUTES_PER_IP_PER_DAY) {
                return false;
            }
            routes.add(route);
            return true;
        }
    }

    private static String text(JsonNode body, String field) {
        JsonNode node = body.get(field);
        return node != null && node.isString() ? node.asString() : null;
    }

    private static BadRequestException invalid() {
        return new BadRequestException("RUM_INVALID", "Métricas inválidas.");
    }

    private static BadRequestException tooLarge() {
        return new BadRequestException("RUM_TOO_LARGE", "El cuerpo supera el tamaño permitido.");
    }
}
