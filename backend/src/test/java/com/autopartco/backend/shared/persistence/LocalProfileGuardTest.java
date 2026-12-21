package com.autopartco.backend.shared.persistence;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class LocalProfileGuardTest {
    @Test
    void acceptsOnlyLocalHosts() {
        assertThatCode(() -> new LocalProfileGuard("jdbc:postgresql://localhost:54329/autopartco"))
                .doesNotThrowAnyException();
        assertThatCode(() -> new LocalProfileGuard("jdbc:postgresql://127.0.0.1:54329/autopartco"))
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> new LocalProfileGuard(
                "jdbc:postgresql://aws-0-us-west-2.pooler.supabase.com:5432/postgres"))
                .isInstanceOf(IllegalStateException.class);
    }
}
