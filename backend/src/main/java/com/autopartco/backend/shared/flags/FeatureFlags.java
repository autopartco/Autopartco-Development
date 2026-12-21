package com.autopartco.backend.shared.flags;

/**
 * Banderas de activación guardadas en {@code feature_flags}. Una clave que no existe está apagada.
 */
public interface FeatureFlags {

    boolean enabled(String key, FlagContext context);

    /** Vuelve a leer las banderas en la siguiente consulta (tras cambiarlas en la BD). */
    void refresh();
}
