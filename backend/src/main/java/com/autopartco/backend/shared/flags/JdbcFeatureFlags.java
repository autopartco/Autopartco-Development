package com.autopartco.backend.shared.flags;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.zip.CRC32;

import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.LoadingCache;

import lombok.extern.slf4j.Slf4j;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Lee todas las banderas de una vez y las guarda {@link #TTL} en memoria (son pocas). {@link FeatureFlagsChanged} o
 * {@link #refresh()} vacían la copia; el TTL cubre los cambios hechos directamente en Supabase y la otra instancia
 * durante un despliegue blue/green.
 * <p>
 * Regla de {@code audience} (objeto JSON):
 * <ul>
 *   <li>vacío {@code {}}: encendida para todos;</li>
 *   <li>{@code "stores": [uuid…]}: encendida para esos almacenes;</li>
 *   <li>{@code "percent": 0–100}: encendida para ese porcentaje estable de almacenes (o de personas sin almacén),
 *   repartido por la clave de la bandera. Sin almacén ni persona no entra en el porcentaje.</li>
 * </ul>
 * {@code stores} y {@code percent} suman: basta cumplir una. Otra clave (p. ej. {@code "store"} mal escrita) apaga la
 * bandera. Si la BD no responde, todas se tratan como apagadas durante {@code RETRY_AFTER_FAILURE}.
 */
@Component
@Slf4j
class JdbcFeatureFlags implements FeatureFlags {
    static final Duration TTL = Duration.ofSeconds(30);
    static final Duration RETRY_AFTER_FAILURE = Duration.ofSeconds(5);
    private static final Set<String> AUDIENCE_KEYS = Set.of("stores", "percent");
    private static final String ALL = "all";

    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final LoadingCache<String, Map<String, Flag>> cache;
    private volatile long failedAtNanos;
    private volatile boolean failed;

    JdbcFeatureFlags(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
        this.cache = Caffeine.newBuilder().expireAfterWrite(TTL).maximumSize(1).build(ignored -> load());
    }

    @Override
    public boolean enabled(String key, FlagContext context) {
        if (failed && System.nanoTime() - failedAtNanos < RETRY_AFTER_FAILURE.toNanos()) {
            return false;
        }
        Map<String, Flag> flags;
        try {
            flags = cache.get(ALL);
            failed = false;
        } catch (RuntimeException e) {
            failedAtNanos = System.nanoTime();
            failed = true;
            log.warn("Feature flags unavailable, all off for {} s: {}", RETRY_AFTER_FAILURE.toSeconds(),
                    e.getClass().getSimpleName());
            return false;
        }
        Flag flag = flags.get(key);
        return flag != null && flag.allows(key, context == null ? FlagContext.anonymous() : context);
    }

    @Override
    public void refresh() {
        failed = false;
        cache.invalidateAll();
    }

    @EventListener
    void on(FeatureFlagsChanged event) {
        refresh();
    }

    private Map<String, Flag> load() {
        List<Map.Entry<String, Flag>> rows = jdbc.sql("SELECT key, enabled, audience::text AS audience FROM feature_flags")
                .query((rs, row) -> Map.entry(rs.getString("key"),
                        parse(rs.getString("key"), rs.getBoolean("enabled"), rs.getString("audience"))))
                .list();
        return Map.ofEntries(rows.toArray(Map.Entry[]::new));
    }

    private Flag parse(String key, boolean enabled, String audienceJson) {
        if (!enabled) {
            return Flag.OFF;
        }
        JsonNode audience;
        try {
            audience = json.readTree(audienceJson == null ? "{}" : audienceJson);
        } catch (RuntimeException e) {
            log.warn("Feature flag {} has invalid audience, treating as off", key);
            return Flag.OFF;
        }
        for (String field : audience.propertyNames()) {
            if (!AUDIENCE_KEYS.contains(field)) {
                log.warn("Feature flag {} has unknown audience field {}, treating as off", key, field);
                return Flag.OFF;
            }
        }
        JsonNode stores = audience.get("stores");
        JsonNode percent = audience.get("percent");
        if (stores == null && percent == null) {
            return Flag.EVERYONE;
        }
        Set<UUID> storeIds = new HashSet<>();
        if (stores != null && stores.isArray()) {
            for (JsonNode store : stores) {
                try {
                    storeIds.add(UUID.fromString(store.asString()));
                } catch (IllegalArgumentException e) {
                    log.warn("Feature flag {} has an invalid store id, ignored", key);
                }
            }
        }
        int pct = percent != null && percent.isNumber() ? Math.max(0, Math.min(100, percent.asInt())) : 0;
        return new Flag(true, false, Set.copyOf(storeIds), pct);
    }

    record Flag(boolean enabled, boolean everyone, Set<UUID> stores, int percent) {
        static final Flag OFF = new Flag(false, false, Set.of(), 0);
        static final Flag EVERYONE = new Flag(true, true, Set.of(), 0);

        boolean allows(String key, FlagContext context) {
            if (!enabled) {
                return false;
            }
            if (everyone) {
                return true;
            }
            if (context.storeId() != null && stores.contains(context.storeId())) {
                return true;
            }
            UUID subject = context.storeId() != null ? context.storeId() : context.personId();
            return subject != null && percent > 0 && bucket(key, subject) < percent;
        }
    }

    /** Cubeta estable 0–99 por bandera y sujeto: el mismo almacén queda siempre dentro o fuera. */
    static int bucket(String key, UUID subject) {
        CRC32 crc = new CRC32();
        crc.update((key + ":" + subject).getBytes(StandardCharsets.UTF_8));
        return (int) (crc.getValue() % 100);
    }
}
