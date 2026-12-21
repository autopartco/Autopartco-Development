package com.autopartco.backend.marketplace.coverage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.core.notification.EmailService;
import com.autopartco.backend.core.organization.CoverageQueries;
import com.autopartco.backend.marketplace.coverage.CoverageWaitlist.JoinRequest;
import com.autopartco.backend.shared.config.AppProperties;
import com.autopartco.backend.shared.events.ListingsChanged;
import com.autopartco.backend.support.CoreSchema;

@Testcontainers(disabledWithoutDocker = true)
class CoverageArrivalNotifierSqlTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static JdbcTemplate jdbc;
    static JdbcClient client;
    static CoverageWaitlist waitlist;

    EmailService email;
    CoverageArrivalNotifier notifier;

    @BeforeAll
    static void prepare() {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        jdbc = new JdbcTemplate(dataSource);
        jdbc.execute(CoverageTestSchema.TABLES);
        client = JdbcClient.create(dataSource);
        waitlist = new CoverageWaitlist(client, new CoverageService(new CoverageQueries(client), 30));
    }

    @BeforeEach
    void reset() {
        CoverageTestSchema.reset(jdbc);
        email = mock(EmailService.class);
        notifier = newNotifier(email);
    }

    private static CoverageArrivalNotifier newNotifier(EmailService email) {
        AppProperties properties = mock(AppProperties.class);
        when(properties.frontendBaseUrl()).thenReturn("https://autopartco.co/");
        return new CoverageArrivalNotifier(client, new CoverageQueries(client),
                new CoverageService(new CoverageQueries(client), 30), email, properties);
    }

    /** Inscribe en Montería (8.75, -75.88) antes de que haya sedes cerca. */
    private static UUID signUp(String address) {
        waitlist.join(new JoinRequest(address, "Montería, Córdoba", "23001", new BigDecimal("8.75"),
                new BigDecimal("-75.88"), true, "2026-12"));
        return jdbc.queryForObject("select id from coverage_waitlist where email = ?", UUID.class, address);
    }

    @Test
    void branchWithinRadiusSendsOneEmailMarksTheRowAndForgetsTheEmail() {
        UUID row = signUp("ana@correo.co");
        UUID token = jdbc.queryForObject("select unsubscribe_token from coverage_waitlist", UUID.class);
        UUID store = CoverageTestSchema.store(jdbc, "Repuestos El Sinú", "ACTIVE");
        UUID branch = CoverageTestSchema.branch(jdbc, store, "Montería", "8.7600", "-75.8700");

        notifier.onListingsChanged(ListingsChanged.ofBranch(branch));

        ArgumentCaptor<String> storeLink = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> unsubscribeLink = ArgumentCaptor.forClass(String.class);
        verify(email).sendCoverageArrived(eq("ana@correo.co"), eq("Montería, Córdoba"), eq("Repuestos El Sinú"),
                eq("Montería"), anyDouble(), storeLink.capture(), unsubscribeLink.capture());
        assertThat(storeLink.getValue()).isEqualTo("https://autopartco.co/tiendas/" + store);
        assertThat(unsubscribeLink.getValue()).isEqualTo("https://autopartco.co/avisos/baja#token=" + token);
        Map<String, Object> saved = jdbc.queryForMap("select * from coverage_waitlist where id = ?", row);
        assertThat(saved.get("email")).isNull();
        assertThat(saved.get("notified_at")).isNotNull();
        assertThat(saved.get("notified_branch_id")).isEqualTo(branch);
        assertThat(saved.get("place_label")).isEqualTo("Montería, Córdoba");
    }

    @Test
    void repeatedEventsDoNotResend() {
        signUp("ana@correo.co");
        UUID store = CoverageTestSchema.store(jdbc, "Repuestos", "ACTIVE");
        UUID branch = CoverageTestSchema.branch(jdbc, store, "Montería", "8.7600", "-75.8700");

        notifier.onListingsChanged(ListingsChanged.ofBranch(branch));
        notifier.onListingsChanged(ListingsChanged.ofStore(store));

        verify(email, times(1)).sendCoverageArrived(anyString(), anyString(), anyString(), anyString(), anyDouble(),
                anyString(), anyString());
    }

    @Test
    void branchBeyondRadiusOrNotVisibleDoesNotNotify() {
        UUID row = signUp("ana@correo.co");
        UUID farStore = CoverageTestSchema.store(jdbc, "Lejano", "ACTIVE");
        UUID far = CoverageTestSchema.branch(jdbc, farStore, "Cartagena", "10.3910", "-75.4794");
        UUID hiddenStore = CoverageTestSchema.store(jdbc, "Sin publicar", "INACTIVE");
        UUID hidden = CoverageTestSchema.branch(jdbc, hiddenStore, "Montería", "8.7600", "-75.8700");

        notifier.onListingsChanged(new ListingsChanged(null, null, java.util.Set.of(far, hidden), null, false));
        notifier.onListingsChanged(ListingsChanged.ofEverything());

        verify(email, never()).sendCoverageArrived(anyString(), anyString(), anyString(), anyString(), anyDouble(),
                anyString(), anyString());
        assertThat(jdbc.queryForObject("select notified_at from coverage_waitlist where id = ?", Object.class, row))
                .isNull();
    }

    @Test
    void failedEmailIsNotRetriedAndTheEmailIsStillForgotten() {
        UUID row = signUp("ana@correo.co");
        doThrow(new IllegalStateException("smtp")).when(email).sendCoverageArrived(anyString(), anyString(),
                anyString(), anyString(), anyDouble(), anyString(), anyString());
        UUID store = CoverageTestSchema.store(jdbc, "Repuestos", "ACTIVE");
        UUID branch = CoverageTestSchema.branch(jdbc, store, "Montería", "8.7600", "-75.8700");

        notifier.onListingsChanged(ListingsChanged.ofBranch(branch));
        notifier.onListingsChanged(ListingsChanged.ofBranch(branch));

        verify(email, times(1)).sendCoverageArrived(anyString(), anyString(), anyString(), anyString(), anyDouble(),
                anyString(), anyString());
        assertThat(jdbc.queryForObject("select email from coverage_waitlist where id = ?", String.class, row)).isNull();
    }

    @Test
    void concurrentEventsSendExactlyOneEmailPerSignup() throws Exception {
        signUp("ana@correo.co");
        signUp("luis@correo.co");
        UUID store = CoverageTestSchema.store(jdbc, "Repuestos", "ACTIVE");
        UUID branch = CoverageTestSchema.branch(jdbc, store, "Montería", "8.7600", "-75.8700");
        EmailService shared = mock(EmailService.class);
        int threads = 6;
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            List<Future<?>> runs = new java.util.ArrayList<>();
            for (int i = 0; i < threads; i++) {
                CoverageArrivalNotifier each = newNotifier(shared);
                runs.add(pool.submit(() -> {
                    start.await();
                    each.onListingsChanged(ListingsChanged.ofBranch(branch));
                    return null;
                }));
            }
            start.countDown();
            for (Future<?> run : runs) {
                run.get();
            }
        } finally {
            pool.shutdownNow();
        }

        verify(shared, times(1)).sendCoverageArrived(eq("ana@correo.co"), anyString(), anyString(), anyString(),
                anyDouble(), anyString(), anyString());
        verify(shared, times(1)).sendCoverageArrived(eq("luis@correo.co"), anyString(), anyString(), anyString(),
                anyDouble(), anyString(), anyString());
    }
}
