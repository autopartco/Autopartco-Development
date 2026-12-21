package com.autopartco.backend.shared.persistence;

import java.net.URI;
import java.util.Set;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Con el perfil {@code local} el backend solo arranca contra una BD de este equipo: si una variable del sistema
 * ({@code SPRING_DATASOURCE_URL}) apunta a otro host, falla al iniciar en vez de escribir en Supabase.
 */
@Component
@Profile("local")
public class LocalProfileGuard {
    private static final Set<String> LOCAL_HOSTS = Set.of("localhost", "127.0.0.1", "[::1]", "::1");

    public LocalProfileGuard(@Value("${spring.datasource.url}") String url) {
        String host = URI.create(url.replaceFirst("^jdbc:", "")).getHost();
        if (host == null || !LOCAL_HOSTS.contains(host)) {
            throw new IllegalStateException("El perfil local solo admite una base de datos local, no " + host + ".");
        }
    }
}
