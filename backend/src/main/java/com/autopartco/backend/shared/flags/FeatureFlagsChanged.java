package com.autopartco.backend.shared.flags;

/** Se publica al cambiar una bandera desde el backend; {@link JdbcFeatureFlags} vacía su caché. */
public record FeatureFlagsChanged(String key) {
}
