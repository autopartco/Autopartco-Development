package com.autopartco.backend.shared.flags;

import java.util.UUID;

/** A quién se le pregunta la bandera; los dos campos pueden ser nulos (visitante anónimo). */
public record FlagContext(UUID storeId, UUID personId) {

    public static FlagContext anonymous() {
        return new FlagContext(null, null);
    }

    public static FlagContext store(UUID storeId) {
        return new FlagContext(storeId, null);
    }

    public static FlagContext person(UUID personId) {
        return new FlagContext(null, personId);
    }
}
