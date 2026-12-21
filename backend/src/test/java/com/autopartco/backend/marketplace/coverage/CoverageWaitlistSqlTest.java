package com.autopartco.backend.marketplace.coverage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.core.organization.CoverageQueries;
import com.autopartco.backend.marketplace.coverage.CoverageWaitlist.JoinRequest;
import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.support.CoreSchema;

@Testcontainers(disabledWithoutDocker = true)
class CoverageWaitlistSqlTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static JdbcTemplate jdbc;
    static CoverageWaitlist waitlist;

    @BeforeAll
    static void prepare() {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        jdbc = new JdbcTemplate(dataSource);
        jdbc.execute(CoverageTestSchema.TABLES);
        JdbcClient client = JdbcClient.create(dataSource);
        waitlist = new CoverageWaitlist(client, new CoverageService(new CoverageQueries(client), 30));
    }

    @BeforeEach
    void reset() {
        CoverageTestSchema.reset(jdbc);
    }

    private static JoinRequest request(String email, String lat, String lng, Boolean consent) {
        return new JoinRequest(email, "Montería, Córdoba", "23001", new BigDecimal(lat), new BigDecimal(lng), consent,
                "2026-12");
    }

    private static int rows() {
        return jdbc.queryForObject("select count(*) from coverage_waitlist", Integer.class);
    }

    @Test
    void storesNormalizedEmailAndPointRoundedOnTheServer() {
        waitlist.join(request("  Ana@Correo.CO ", "8.74791", "-75.88143", true));

        Map<String, Object> row = jdbc.queryForMap("select * from coverage_waitlist");
        assertThat(row.get("email")).isEqualTo("ana@correo.co");
        assertThat((BigDecimal) row.get("latitude")).isEqualByComparingTo("8.75");
        assertThat((BigDecimal) row.get("longitude")).isEqualByComparingTo("-75.88");
        assertThat(row.get("municipality_code")).isEqualTo("23001");
        assertThat(row.get("consent_version")).isEqualTo("2026-12");
        assertThat(row.get("consented_at")).isNotNull();
        assertThat(row.get("notified_at")).isNull();
    }

    @Test
    void duplicatePendingSignupKeepsASingleRow() {
        waitlist.join(request("ana@correo.co", "8.748", "-75.881", true));
        waitlist.join(request("ANA@correo.co", "8.751", "-75.879", true));

        assertThat(rows()).isEqualTo(1);
    }

    @Test
    void withoutConsentNothingIsStored() {
        assertThatThrownBy(() -> waitlist.join(request("ana@correo.co", "8.75", "-75.88", null)))
                .isInstanceOf(BadRequestException.class)
                .hasFieldOrPropertyWithValue("code", "WAITLIST_CONSENT_REQUIRED");
        assertThatThrownBy(() -> waitlist.join(request("ana@correo.co", "8.75", "-75.88", false)))
                .isInstanceOf(BadRequestException.class);
        assertThat(rows()).isZero();
    }

    @Test
    void invalidEmailPlaceOrPointIsRejected() {
        assertThatThrownBy(() -> waitlist.join(request("no-es-correo", "8.75", "-75.88", true)))
                .hasFieldOrPropertyWithValue("code", "WAITLIST_EMAIL_INVALID");
        assertThatThrownBy(() -> waitlist.join(request("ana@correo.co", "40.4", "-3.7", true)))
                .hasFieldOrPropertyWithValue("code", "WAITLIST_POINT_INVALID");
        assertThatThrownBy(() -> waitlist.join(new JoinRequest("ana@correo.co", "Montería\r\nBcc: x@y.co", null,
                new BigDecimal("8.75"), new BigDecimal("-75.88"), true, "2026-12")))
                .hasFieldOrPropertyWithValue("code", "WAITLIST_PLACE_INVALID");
        assertThat(rows()).isZero();
    }

    @Test
    void placeWithLinksIsRejected() {
        for (String place : new String[] {"Gana en https://x.y", "visita www.premio.com", "premio.co gratis", "a@b"}) {
            assertThatThrownBy(() -> waitlist.join(new JoinRequest("ana@correo.co", place, null, new BigDecimal("8.75"),
                    new BigDecimal("-75.88"), true, "2026-12")))
                    .hasFieldOrPropertyWithValue("code", "WAITLIST_PLACE_INVALID");
        }
        waitlist.join(new JoinRequest("ana@correo.co", "Bogotá D.C., Sta. Marta", null, new BigDecimal("8.75"),
                new BigDecimal("-75.88"), true, "2026-12"));
        assertThat(rows()).isEqualTo(1);
    }

    @Test
    void pointAlreadyCoveredIsAcceptedButNotStored() {
        CoverageTestSchema.branch(jdbc, CoverageTestSchema.store(jdbc, "Repuestos", "ACTIVE"), "Montería",
                "8.7600", "-75.8800");

        waitlist.join(request("ana@correo.co", "8.75", "-75.88", true));

        assertThat(rows()).isZero();
    }

    @Test
    void unsubscribeDeletesTheRowAndUnknownTokensAreIgnored() {
        waitlist.join(request("ana@correo.co", "8.75", "-75.88", true));
        UUID token = jdbc.queryForObject("select unsubscribe_token from coverage_waitlist", UUID.class);

        waitlist.unsubscribe(UUID.randomUUID());
        assertThat(rows()).isEqualTo(1);
        waitlist.unsubscribe(null);
        waitlist.unsubscribe(token);
        assertThat(rows()).isZero();
    }
}
