package com.autopartco.backend.shared.flags;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import java.util.stream.IntStream;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.support.CoreSchema;

import tools.jackson.databind.json.JsonMapper;

@Testcontainers(disabledWithoutDocker = true)
class FeatureFlagsTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static final UUID PILOT = UUID.fromString("00000000-0000-0000-0000-0000000000a1");
    static final UUID OTHER = UUID.fromString("00000000-0000-0000-0000-0000000000b2");

    static JdbcClient jdbc;
    JdbcFeatureFlags flags;

    @BeforeAll
    static void prepare() {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        CoreSchema.load(dataSource);
        jdbc = JdbcClient.create(dataSource);
    }

    @BeforeEach
    void clean() {
        jdbc.sql("DELETE FROM feature_flags").update();
        flags = new JdbcFeatureFlags(jdbc, JsonMapper.builder().build());
    }

    @Test
    void unknownAndDisabledFlagsAreOff() {
        flag("shipping.quotes", false, "{}");

        assertThat(flags.enabled("does.not.exist", FlagContext.store(PILOT))).isFalse();
        assertThat(flags.enabled("shipping.quotes", FlagContext.store(PILOT))).isFalse();
    }

    @Test
    void anEnabledFlagWithoutAudienceIsOnForEveryone() {
        flag("help.center", true, "{}");

        assertThat(flags.enabled("help.center", FlagContext.anonymous())).isTrue();
        assertThat(flags.enabled("help.center", null)).isTrue();
    }

    @Test
    void aStoreListOnlyEnablesThoseStores() {
        flag("pos.offline", true, "{\"stores\":[\"" + PILOT + "\",\"no-es-uuid\"]}");

        assertThat(flags.enabled("pos.offline", FlagContext.store(PILOT))).isTrue();
        assertThat(flags.enabled("pos.offline", FlagContext.store(OTHER))).isFalse();
        assertThat(flags.enabled("pos.offline", FlagContext.anonymous())).isFalse();
    }

    @Test
    void aMisspelledAudienceFieldTurnsTheFlagOffInsteadOfOnForEveryone() {
        flag("pos.offline", true, "{\"store\":[\"" + PILOT + "\"]}");

        assertThat(flags.enabled("pos.offline", FlagContext.store(PILOT))).isFalse();
        assertThat(flags.enabled("pos.offline", FlagContext.anonymous())).isFalse();
    }

    @Test
    void aPercentageIsStablePerSubjectAndRoughlyTheRequestedShare() {
        flag("new.checkout", true, "{\"percent\":30}");

        long on = IntStream.range(0, 2_000)
                .filter(i -> flags.enabled("new.checkout", FlagContext.store(new UUID(7, i))))
                .count();
        assertThat(on).isBetween(480L, 720L);

        UUID store = new UUID(7, 11);
        boolean first = flags.enabled("new.checkout", FlagContext.store(store));
        assertThat(IntStream.range(0, 20).allMatch(i -> flags.enabled("new.checkout", FlagContext.store(store)) == first))
                .isTrue();
        assertThat(flags.enabled("new.checkout", FlagContext.anonymous())).isFalse();

        flag("all.in", true, "{\"percent\":100}");
        flags.refresh();
        assertThat(flags.enabled("all.in", FlagContext.person(OTHER))).isTrue();
    }

    @Test
    void changesAreSeenAfterTheChangeEventNotBefore() {
        flag("ads.v2", false, "{}");
        assertThat(flags.enabled("ads.v2", FlagContext.anonymous())).isFalse();

        jdbc.sql("UPDATE feature_flags SET enabled = true WHERE key = 'ads.v2'").update();
        assertThat(flags.enabled("ads.v2", FlagContext.anonymous())).isFalse();

        flags.on(new FeatureFlagsChanged("ads.v2"));
        assertThat(flags.enabled("ads.v2", FlagContext.anonymous())).isTrue();
    }

    @Test
    void ifTheDatabaseFailsFlagsAreOff() {
        JdbcFeatureFlags broken = new JdbcFeatureFlags(
                JdbcClient.create(new DriverManagerDataSource("jdbc:postgresql://127.0.0.1:1/none", "x", "x")),
                JsonMapper.builder().build());

        assertThat(broken.enabled("help.center", FlagContext.anonymous())).isFalse();
    }

    private static void flag(String key, boolean enabled, String audience) {
        jdbc.sql("INSERT INTO feature_flags (key, enabled, audience) VALUES (:k, :e, CAST(:a AS jsonb))")
                .param("k", key).param("e", enabled).param("a", audience).update();
    }
}
