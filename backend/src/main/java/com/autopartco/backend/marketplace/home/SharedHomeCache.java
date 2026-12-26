package com.autopartco.backend.marketplace.home;

import java.util.function.Supplier;

import org.springframework.stereotype.Component;

import com.autopartco.backend.shared.cache.AppCaches;
import com.autopartco.backend.shared.cache.ResilientCacheManager;
import com.autopartco.backend.shared.cache.TypedCache;

/**
 * {@link HomeCache} sobre la caché {@code home} del {@link ResilientCacheManager} (60 s por área redondeada a 0,1°):
 * copia local y, con {@code REDIS_URL}, compartida en Redis. No se vacía al editar el catálogo: caduca sola (B9). Los
 * anuncios y sus tokens nunca pasan por aquí.
 */
@Component
public class SharedHomeCache implements HomeCache {
    private final TypedCache<HomeContent> cache;

    public SharedHomeCache(ResilientCacheManager caches) {
        this.cache = caches.typed(AppCaches.HOME, HomeContent.class);
    }

    @Override
    public HomeContent get(HomeArea area, Supplier<HomeContent> loader) {
        return cache.get(key(area), loader);
    }

    static String key(HomeArea area) {
        return (area.lat() == null ? "-" : area.lat().toPlainString()) + '|'
                + (area.lng() == null ? "-" : area.lng().toPlainString()) + '|'
                + (area.cityCode() == null ? "-" : area.cityCode());
    }
}
