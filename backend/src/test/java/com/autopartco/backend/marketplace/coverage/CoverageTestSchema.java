package com.autopartco.backend.marketplace.coverage;

import java.math.BigDecimal;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;

/** Tablas mínimas para las pruebas SQL de cobertura; {@code coverage_waitlist} igual a la de Supabase. */
final class CoverageTestSchema {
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
            create table coverage_waitlist (
              id uuid primary key default gen_random_uuid(),
              email text check (email is null or length(email) between 3 and 254),
              place_label varchar(120) not null check (length(btrim(place_label)) > 0),
              municipality_code varchar(5) check (municipality_code is null or municipality_code ~ '^[0-9]{5}$'),
              latitude numeric(7,4) not null check (latitude between -4.3 and 13.5),
              longitude numeric(7,4) not null check (longitude between -82 and -66.8),
              consent_version varchar(20) not null,
              consented_at timestamptz not null,
              unsubscribe_token uuid not null default gen_random_uuid() unique,
              notified_at timestamptz,
              notified_branch_id uuid references branches(id) on delete set null,
              created_at timestamptz not null default now(),
              constraint coverage_waitlist_notified_consistent check (notified_at is not null or email is not null));
            create unique index coverage_waitlist_pending_uq
              on coverage_waitlist (lower(email), latitude, longitude) where notified_at is null;
            create index coverage_waitlist_pending_idx
              on coverage_waitlist (latitude, longitude) where notified_at is null;
            """;

    private CoverageTestSchema() {
    }

    static void reset(JdbcTemplate jdbc) {
        jdbc.execute("delete from coverage_waitlist; delete from branches; delete from locations; delete from store;");
    }

    static UUID store(JdbcTemplate jdbc, String name, String stateCode) {
        return jdbc.queryForObject("""
                insert into store (business_name, state) values (?, (select id from states where code = ?))
                returning id""", UUID.class, name, stateCode);
    }

    static UUID branch(JdbcTemplate jdbc, UUID storeId, String city, String lat, String lng) {
        UUID location = jdbc.queryForObject("""
                insert into locations (city, department, latitude, longitude) values (?, 'Dpto', ?, ?) returning id""",
                UUID.class, city, new BigDecimal(lat), new BigDecimal(lng));
        return jdbc.queryForObject("""
                insert into branches (store_id, location_id, state)
                values (?, ?, (select id from states where code = 'ACTIVE')) returning id""",
                UUID.class, storeId, location);
    }
}
