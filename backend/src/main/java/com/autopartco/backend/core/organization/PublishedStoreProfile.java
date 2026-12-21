package com.autopartco.backend.core.organization;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.jspecify.annotations.Nullable;

/**
 * Datos públicos de un almacén publicado. Nunca incluye NIT ni correo del almacén.
 *
 * @param logoUrl URL pública versionada ({@link StoreBrand#url}) o {@code null}
 * @param cities ciudades de las sucursales activas, sin repetir y en orden alfabético
 * @param branchCount sucursales activas
 */
public record PublishedStoreProfile(
        UUID id,
        String name,
        @Nullable String description,
        @Nullable String logoUrl,
        @Nullable String bannerUrl,
        List<String> cities,
        int branchCount,
        @Nullable LocalDate memberSince,
        PublicContact contact,
        BusinessType businessType
) {
    public PublishedStoreProfile(UUID id, String name, String description, String logoUrl, String bannerUrl,
            List<String> cities, int branchCount, LocalDate memberSince, PublicContact contact) {
        this(id, name, description, logoUrl, bannerUrl, cities, branchCount, memberSince, contact, BusinessType.PARTS);
    }

    /** Contacto público que el almacén decide mostrar (todos opcionales). */
    public record PublicContact(
            @Nullable String whatsapp,
            @Nullable String phone,
            @Nullable String website,
            @Nullable String instagram,
            @Nullable String facebook,
            @Nullable String tiktok,
            @Nullable String youtube,
            @Nullable String x,
            @Nullable String email
    ) {
        public static final PublicContact EMPTY =
                new PublicContact(null, null, null, null, null, null, null, null, null);
    }
}
