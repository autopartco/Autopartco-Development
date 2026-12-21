package com.autopartco.backend.core.organization;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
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

import com.autopartco.backend.core.organization.CoverageQueries.NearestBranch;
import com.autopartco.backend.support.CoreSchema;

/**
 * SQL de {@link CoverageQueries} contra PostgreSQL real, con solo las columnas que usa la consulta: agrupación por
 * ciudad, distancia haversine y los filtros de sede visible (activa, almacén publicado, coordenadas, sin borrado).
 */
@Testcontainers(disabledWithoutDocker = true)
class CoverageQueriesSqlTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static final String TABLES = """
            create table states (id uuid primary key default gen_random_uuid(), code text not null,
              deleted_at timestamptz);
            create table store (id uuid primary key default gen_random_uuid(), business_name text not null,
              state uuid not null references states(id), deleted_at timestamptz);
            create table locations (id uuid primary key default gen_random_uuid(), city text, department text,
              latitude numeric(10,7), longitude numeric(10,7), deleted_at timestamptz);
            create table branches (id uuid primary key default gen_random_uuid(),
              store_id uuid not null references store(id), location_id uuid references locations(id),
              state uuid not null references states(id), deleted_at timestamptz);
            insert into states (code) values ('ACTIVE'), ('INACTIVE');
            """;

    static JdbcTemplate jdbc;
    static CoverageQueries queries;

    @BeforeAll
    static void prepare() {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        jdbc = new JdbcTemplate(dataSource);
        jdbc.execute(TABLES);
        queries = new CoverageQueries(JdbcClient.create(dataSource));
    }

    @BeforeEach
    void reset() {
        jdbc.execute("delete from branches; delete from locations; delete from store;");
    }

    private static UUID state(String code) {
        return jdbc.queryForObject("select id from states where code = ?", UUID.class, code);
    }

    private static UUID store(String storeState) {
        return jdbc.queryForObject("insert into store (business_name, state) values ('Almacén', ?) returning id",
                UUID.class, state(storeState));
    }

    private static UUID branch(UUID storeId, String branchState, String city, String department, String lat,
            String lng) {
        UUID location = jdbc.queryForObject("""
                insert into locations (city, department, latitude, longitude) values (?, ?, ?, ?) returning id""",
                UUID.class, city, department, lat == null ? null : new BigDecimal(lat),
                lng == null ? null : new BigDecimal(lng));
        return jdbc.queryForObject("insert into branches (store_id, location_id, state) values (?, ?, ?) returning id",
                UUID.class, storeId, location, state(branchState));
    }

    @Test
    void citiesCountOnlyVisibleBranchesOrderedByCount() {
        UUID active = store("ACTIVE");
        branch(active, "ACTIVE", "Cartagena", "Bolívar", "10.3910", "-75.4794");
        branch(active, "ACTIVE", "Cartagena", "Bolívar", "10.4236", "-75.5253");
        branch(active, "ACTIVE", "Barranquilla", "Atlántico", "10.9685", "-74.7813");
        branch(active, "INACTIVE", "Montería", "Córdoba", "8.7479", "-75.8814");
        branch(active, "ACTIVE", "Sincelejo", "Sucre", null, null);
        branch(store("INACTIVE"), "ACTIVE", "Medellín", "Antioquia", "6.2442", "-75.5812");
        UUID deleted = branch(active, "ACTIVE", "Bogotá", "Cundinamarca", "4.6097", "-74.0817");
        jdbc.update("update branches set deleted_at = now() where id = ?", deleted);

        assertThat(queries.cities())
                .extracting(c -> c.city() + "/" + c.department() + "/" + c.branches())
                .containsExactly("Cartagena/Bolívar/2", "Barranquilla/Atlántico/1");
    }

    @Test
    void nearestReturnsTheClosestVisibleBranchWithHaversineDistance() {
        UUID active = store("ACTIVE");
        UUID cartagena = branch(active, "ACTIVE", "Cartagena", "Bolívar", "10.3910", "-75.4794");
        branch(active, "ACTIVE", "Barranquilla", "Atlántico", "10.9685", "-74.7813");
        branch(store("INACTIVE"), "ACTIVE", "Montería", "Córdoba", "8.7479", "-75.8814");

        NearestBranch fromMonteria = queries.nearest(new BigDecimal("8.75"), new BigDecimal("-75.88")).orElseThrow();
        assertThat(fromMonteria.branchId()).isEqualTo(cartagena);
        assertThat(fromMonteria.city()).isEqualTo("Cartagena");
        // Montería → Cartagena en línea recta: ~185 km.
        assertThat(fromMonteria.distanceKm()).isBetween(new BigDecimal("180"), new BigDecimal("190"));
        assertThat(fromMonteria.distanceKm().scale()).isEqualTo(1);

        NearestBranch inCartagena = queries.nearest(new BigDecimal("10.39"), new BigDecimal("-75.48")).orElseThrow();
        assertThat(inCartagena.distanceKm()).isLessThan(new BigDecimal("1"));
    }

    @Test
    void nearestIsEmptyWithoutVisibleBranches() {
        branch(store("INACTIVE"), "ACTIVE", "Cartagena", "Bolívar", "10.3910", "-75.4794");

        assertThat(queries.nearest(new BigDecimal("10.39"), new BigDecimal("-75.48"))).isEmpty();
        assertThat(queries.cities()).isEmpty();
    }
}
