package com.autopartco.backend.operations.metrics;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.support.CoreSchema;

/** Agregación RUM contra Postgres: histogramas que se suman entre lotes, p75 y tope de filas por día. */
@Testcontainers(disabledWithoutDocker = true)
class WebVitalsRecorderSqlTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    /** Misma definición que la tabla de Supabase. */
    static final String TABLE = """
            create table web_vitals_daily (
              day date not null,
              route text not null check (char_length(route) between 1 and 100),
              device text not null check (device in ('mobile','tablet','desktop')),
              metric text not null check (metric in ('LCP','INP','CLS','TTFB')),
              p75 numeric not null default 0,
              samples integer not null default 0 check (samples >= 0),
              buckets integer[] not null,
              updated_at timestamptz not null default now(),
              primary key (day, route, device, metric))
            """;

    static JdbcTemplate jdbc;
    // 2026-12-20 15:00 UTC = 10:00 en Bogotá.
    final Clock clock = Clock.fixed(Instant.parse("2026-12-20T15:00:00Z"), ZoneOffset.UTC);
    WebVitalsRecorder recorder;

    @BeforeAll
    static void prepare() {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        jdbc = new JdbcTemplate(dataSource);
        jdbc.execute(TABLE);
    }

    @BeforeEach
    void reset() {
        jdbc.update("delete from web_vitals_daily");
        recorder = new WebVitalsRecorder(jdbc, Runnable::run, clock);
    }

    @Test
    void batchesAddUpAndP75ComesFromTheWholeHistogram() {
        for (int i = 0; i < 3; i++) {
            recorder.record("/producto/:id", "mobile", Map.of("LCP", 900d));
        }
        recorder.flush();
        recorder.record("/producto/:id", "mobile", Map.of("LCP", 4200d));
        recorder.flush();
        new WebVitalsRecorder(jdbc, Runnable::run, clock).flush(); // instancia vacía: no cambia nada

        Map<String, Object> row = jdbc.queryForMap("""
                select day, samples, p75 from web_vitals_daily where route = '/producto/:id' and metric = 'LCP'""");
        assertThat(row.get("day").toString()).isEqualTo(LocalDate.of(2026, 12, 20).toString());
        assertThat(row.get("samples")).isEqualTo(4);
        // 3 de 4 en la cubeta ≤ 1000 ms: el p75 es 1000.
        assertThat((BigDecimal) row.get("p75")).isEqualByComparingTo("1000");

        recorder.record("/producto/:id", "mobile", Map.of("LCP", 4200d));
        recorder.flush();
        assertThat(jdbc.queryForObject("select p75 from web_vitals_daily where metric = 'LCP'", BigDecimal.class))
                .isEqualByComparingTo("5000");
    }

    @Test
    void ignoresUnknownAndOutOfRangeMetrics() {
        Map<String, Double> metrics = new HashMap<>();
        metrics.put("LCP", -1d);
        metrics.put("CLS", 0.04);
        metrics.put("FID", 10d);
        metrics.put("INP", null);
        metrics.put("TTFB", 999_999d);
        recorder.record("/", "desktop", metrics);
        recorder.flush();

        assertThat(jdbc.queryForList("select metric from web_vitals_daily", String.class)).containsExactly("CLS");
        assertThat(jdbc.queryForObject("select p75 from web_vitals_daily", BigDecimal.class))
                .isEqualByComparingTo("0.05");
    }

    @Test
    void stopsCreatingRowsAtTheDailyCap() {
        jdbc.update("""
                insert into web_vitals_daily (day, route, device, metric, buckets)
                select date '2026-12-20', '/r' || g, 'mobile', 'LCP', array_fill(0, array[26])
                from generate_series(1, ?) g""", WebVitalsRecorder.MAX_ROWS_PER_DAY);

        recorder.record("/nueva", "mobile", Map.of("LCP", 900d));
        recorder.record("/r1", "mobile", Map.of("LCP", 900d));
        recorder.flush();

        assertThat(jdbc.queryForObject("select count(*) from web_vitals_daily where route = '/nueva'", Integer.class))
                .isZero();
        assertThat(jdbc.queryForObject("select samples from web_vitals_daily where route = '/r1'", Integer.class))
                .isEqualTo(1);
    }

    @Test
    void concurrentInstancesNeverLoseSamples() throws Exception {
        var pool = java.util.concurrent.Executors.newFixedThreadPool(4);
        var tasks = new java.util.ArrayList<java.util.concurrent.Callable<Void>>();
        for (int n = 0; n < 8; n++) {
            tasks.add(() -> {
                WebVitalsRecorder other = new WebVitalsRecorder(jdbc, Runnable::run, clock);
                for (int i = 0; i < 25; i++) {
                    other.record("/buscar", "mobile", Map.of("INP", 120d));
                }
                other.flush();
                return null;
            });
        }
        for (var future : pool.invokeAll(tasks)) {
            future.get();
        }
        pool.shutdown();
        assertThat(jdbc.queryForObject("select samples from web_vitals_daily where route = '/buscar'", Integer.class))
                .isEqualTo(200);
        assertThat(jdbc.queryForObject("select p75 from web_vitals_daily where route = '/buscar'", BigDecimal.class))
                .isEqualByComparingTo("150");
    }
}
