package com.autopartco.backend.operations.metrics;

import java.sql.Array;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;

/**
 * Agrega en memoria las métricas RUM y las vuelca a {@code web_vitals_daily} como mucho una vez por minuto (y al
 * apagar), en un hilo propio: nunca bloquea ni falla la respuesta. Cada lote suma su histograma al de la fila en un
 * solo {@code INSERT ... ON CONFLICT DO UPDATE}, así que varias instancias (despliegue blue/green) no se pisan. No usa {@code @Scheduled}: cada
 * instancia vuelca solo lo suyo. Tope de filas nuevas por día ({@value #MAX_ROWS_PER_DAY}) para que rutas inventadas
 * no llenen la tabla. Día en hora de Colombia.
 */
@Slf4j
@Service
public class WebVitalsRecorder {
    static final int MAX_ROWS_PER_DAY = 2_000;
    static final int MAX_PENDING_KEYS = 5_000;
    static final Duration FLUSH_EVERY = Duration.ofMinutes(1);
    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");

    /**
     * Suma el lote al histograma de la fila en un solo viaje (sin bloqueo explícito: la fila se bloquea solo durante
     * el UPDATE). Crea la fila mientras el día tenga menos de {@code MAX_ROWS_PER_DAY}; una fila que ya existe siempre
     * suma.
     */
    static final String UPSERT = """
            INSERT INTO web_vitals_daily (day, route, device, metric, buckets, samples)
            SELECT ?, ?, ?, ?, ?, ?
            WHERE (SELECT count(*) FROM web_vitals_daily WHERE day = ?) < ?
               OR EXISTS (SELECT 1 FROM web_vitals_daily WHERE day = ? AND route = ? AND device = ? AND metric = ?)
            ON CONFLICT (day, route, device, metric) DO UPDATE SET
                buckets = (SELECT array_agg(coalesce(a, 0) + coalesce(b, 0) ORDER BY i)
                           FROM unnest(web_vitals_daily.buckets, EXCLUDED.buckets) WITH ORDINALITY AS t(a, b, i)),
                samples = web_vitals_daily.samples + EXCLUDED.samples,
                updated_at = now()
            RETURNING buckets, samples
            """;
    /** Solo si nadie sumó entre medias; si alguien lo hizo, su propio UPDATE deja el p75 al día. */
    static final String UPDATE_P75 = """
            UPDATE web_vitals_daily SET p75 = ?
            WHERE day = ? AND route = ? AND device = ? AND metric = ? AND samples = ?
            """;
    static final Duration MAX_SHUTDOWN_FLUSH = Duration.ofSeconds(10);

    record Key(LocalDate day, String route, String device, String metric) {
    }

    private final JdbcTemplate jdbc;
    private final Executor executor;
    private final Clock clock;
    private final AtomicReference<ConcurrentHashMap<Key, int[]>> pending =
            new AtomicReference<>(new ConcurrentHashMap<>());
    private volatile Instant lastFlush;

    @Autowired
    public WebVitalsRecorder(JdbcTemplate jdbc) {
        this(jdbc, defaultExecutor(), Clock.systemUTC());
    }

    WebVitalsRecorder(JdbcTemplate jdbc, Executor executor, Clock clock) {
        this.jdbc = jdbc;
        this.executor = executor;
        this.clock = clock;
        this.lastFlush = clock.instant();
    }

    /** Suma las métricas válidas de una visita; lo desconocido o fuera de rango se ignora. Nunca lanza. */
    public void record(String route, String device, Map<String, Double> metrics) {
        try {
            LocalDate day = LocalDate.now(clock.withZone(BOGOTA));
            ConcurrentHashMap<Key, int[]> current = pending.get();
            metrics.forEach((metric, value) -> {
                if (!WebVitalsBuckets.known(metric) || value == null || value.isNaN() || value < 0
                        || value > WebVitalsBuckets.MAX_VALUE.get(metric)) {
                    return;
                }
                Key key = new Key(day, route, device, metric);
                if (!current.containsKey(key) && current.size() >= MAX_PENDING_KEYS) {
                    return;
                }
                int[] counts = current.computeIfAbsent(key, k -> new int[WebVitalsBuckets.size(metric)]);
                synchronized (counts) {
                    counts[WebVitalsBuckets.index(metric, value)]++;
                }
            });
            if (Duration.between(lastFlush, clock.instant()).compareTo(FLUSH_EVERY) >= 0) {
                lastFlush = clock.instant();
                executor.execute(this::flush);
            }
        } catch (RuntimeException e) {
            log.debug("Métrica RUM descartada: {}", e.getMessage());
        }
    }

    /** Vuelca lo acumulado. */
    public void flush() {
        flush(null);
    }

    /** Al apagar, como mucho {@link #MAX_SHUTDOWN_FLUSH}: lo que no alcance se pierde (es una muestra). */
    @PreDestroy
    public void flushOnShutdown() {
        flush(clock.instant().plus(MAX_SHUTDOWN_FLUSH));
    }

    private void flush(Instant deadline) {
        Map<Key, int[]> batch = pending.getAndSet(new ConcurrentHashMap<>());
        for (Map.Entry<Key, int[]> entry : batch.entrySet()) {
            if (deadline != null && clock.instant().isAfter(deadline)) {
                return;
            }
            int[] counts;
            synchronized (entry.getValue()) {
                counts = entry.getValue().clone();
            }
            try {
                merge(entry.getKey(), counts);
            } catch (RuntimeException e) {
                log.warn("No se pudo guardar RUM de {} {}: {}", entry.getKey().route(), entry.getKey().metric(),
                        e.getMessage());
            }
        }
    }

    private void merge(Key key, int[] counts) {
        int added = java.util.Arrays.stream(counts).sum();
        if (added == 0) {
            return;
        }
        Integer[] boxed = java.util.Arrays.stream(counts).boxed().toArray(Integer[]::new);
        record Stored(int[] buckets, int samples) {
        }
        Stored stored = jdbc.query(con -> {
            var ps = con.prepareStatement(UPSERT);
            ps.setObject(1, key.day());
            ps.setString(2, key.route());
            ps.setString(3, key.device());
            ps.setString(4, key.metric());
            ps.setArray(5, con.createArrayOf("integer", boxed));
            ps.setInt(6, added);
            ps.setObject(7, key.day());
            ps.setInt(8, MAX_ROWS_PER_DAY);
            ps.setObject(9, key.day());
            ps.setString(10, key.route());
            ps.setString(11, key.device());
            ps.setString(12, key.metric());
            return ps;
        }, rs -> rs.next() ? new Stored(toInts(rs.getArray(1)), rs.getInt(2)) : null);
        if (stored == null) {
            return; // tope del día alcanzado
        }
        jdbc.update(UPDATE_P75, WebVitalsBuckets.p75(key.metric(), stored.buckets()), key.day(), key.route(),
                key.device(), key.metric(), stored.samples());
    }

    private static int[] toInts(Array array) throws SQLException {
        Object[] values = (Object[]) array.getArray();
        int[] ints = new int[values.length];
        for (int i = 0; i < values.length; i++) {
            ints[i] = values[i] == null ? 0 : ((Number) values[i]).intValue();
        }
        return ints;
    }

    private static ExecutorService defaultExecutor() {
        return new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(4),
                Thread.ofPlatform().name("rum-flush").daemon().factory(), new ThreadPoolExecutor.DiscardPolicy());
    }
}
