package com.autopartco.backend.core.advertising;

import java.util.List;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;

import com.autopartco.backend.shared.cache.AppCaches;
import com.autopartco.backend.shared.cache.ResilientCacheManager;
import com.autopartco.backend.shared.cache.TypedCache;

import tools.jackson.core.type.TypeReference;

/**
 * {@link AdCandidateCache} sobre la caché {@code ads:active} del {@link ResilientCacheManager} (60 s por ubicación):
 * copia local y, con {@code REDIS_URL}, compartida en Redis. Guarda candidatos (campaña, producto, segmentación), nunca
 * anuncios elegidos ni tokens. {@link #invalidate()} la vacía (en Redis también, así que vale para todas las
 * instancias).
 */
@Component
public class SharedAdCandidateCache implements AdCandidateCache {
    private final TypedCache<List<AdCandidate>> cache;

    public SharedAdCandidateCache(ResilientCacheManager caches) {
        this.cache = caches.typed(AppCaches.ADS_ACTIVE, new TypeReference<List<AdCandidate>>() {
        }.getType());
    }

    @Override
    public List<AdCandidate> get(AdPlacement placement, Supplier<List<AdCandidate>> loader) {
        return cache.get(placement.name(), () -> List.copyOf(loader.get()));
    }

    @Override
    public void invalidate() {
        cache.clear();
    }
}
