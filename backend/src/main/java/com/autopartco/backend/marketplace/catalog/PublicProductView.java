package com.autopartco.backend.marketplace.catalog;

import java.net.URI;
import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import com.autopartco.backend.core.catalog.ProductResponse;

/**
 * Vista pública de un producto: quita los metadatos internos de carga de {@code attributes} y expone el crédito de
 * la foto como {@code photoCredit}. Usa lista NEGRA (no blanca) para no perder atributos útiles desconocidos; las
 * claves se comparan normalizadas (minúsculas, sin tildes, espacios y guiones a «_»). Para ocultar otra clave de
 * carga, añádela a {@link #INTERNAL_KEYS}. La descripción no se modifica.
 */
public final class PublicProductView {
    /** Claves internas de carga, normalizadas (ES y EN). */
    static final Set<String> INTERNAL_KEYS = Set.of(
            "photo_source", "foto_fuente", "photo_url", "foto_url", "image_source", "fuente_foto", "fuente_imagen",
            "photo_credit", "photo_credits", "foto_credito", "foto_creditos", "credito_foto", "creditos_foto",
            "image_credit", "image_credits",
            "demand_weight", "demanda_peso", "peso_demanda",
            "catalog_batch", "lote_catalogo", "batch", "lote_carga",
            "initial_stock", "stock_inicial", "inventario_inicial",
            "recommended_units", "unidades_recomendadas",
            "seed", "seed_source", "import_source", "imported_at", "import_batch", "source_row", "load_batch",
            // Vistas en producción (2026-12-07): datos de carga o ya expuestos en otro campo (precio, compatibilidad).
            "stock_origin", "originality", "fitment_evidence", "base_price_cop", "vehicle_make", "vehicle_model");

    /** Claves que pueden traer el origen de la foto, por orden de preferencia (normalizadas). */
    private static final List<String> CREDIT_KEYS = List.of(
            "photo_credit", "photo_credits", "foto_credito", "foto_creditos", "credito_foto", "creditos_foto",
            "image_credit", "image_credits", "photo_source", "foto_fuente", "fuente_foto", "image_source",
            "fuente_imagen", "photo_url", "foto_url");

    private static final int MAX_CREDIT = 120;

    private PublicProductView() {
    }

    public static ProductResponse of(ProductResponse product) {
        if (product == null) {
            return null;
        }
        Map<String, Object> source = product.attributes();
        return new ProductResponse(product.id(), product.storeId(), product.branchId(), product.branchName(),
                product.name(), product.sku(), product.partNumber(), product.description(), product.price(),
                product.effectivePrice(), product.discountAmount(), product.appliedPromotionName(),
                product.quantity(), product.manufacturerId(), product.manufacturerName(),
                product.manufacturerApproved(), product.categoryId(), product.state(), product.universal(),
                publicAttributes(source), product.vehicleRules(), product.images(), product.appliedPromotionId(),
                product.appliedPromotionAudience(), product.rating(), product.reviewCount(), photoCredit(source));
    }

    public static List<ProductResponse> of(List<ProductResponse> products) {
        return products == null ? null : products.stream().map(PublicProductView::of).toList();
    }

    static Map<String, Object> publicAttributes(Map<String, Object> attributes) {
        if (attributes == null) {
            return null;
        }
        Map<String, Object> result = new LinkedHashMap<>();
        attributes.forEach((key, value) -> {
            if (!INTERNAL_KEYS.contains(normalizeKey(key))) {
                result.put(key, value);
            }
        });
        return result;
    }

    /** Crédito corto de la foto: texto tal cual, o el dominio si solo hay una URL. Nulo si no hay. */
    static String photoCredit(Map<String, Object> attributes) {
        if (attributes == null || attributes.isEmpty()) {
            return null;
        }
        Map<String, Object> byKey = new LinkedHashMap<>();
        attributes.forEach((key, value) -> byKey.putIfAbsent(normalizeKey(key), value));
        for (String key : CREDIT_KEYS) {
            Object value = byKey.get(key);
            String credit = value == null ? null : shorten(value.toString().trim());
            if (credit != null && !credit.isEmpty()) {
                return credit;
            }
        }
        return null;
    }

    private static String shorten(String text) {
        if (text.regionMatches(true, 0, "http://", 0, 7) || text.regionMatches(true, 0, "https://", 0, 8)) {
            try {
                String host = URI.create(text).getHost();
                if (host == null || host.isBlank()) {
                    return null;
                }
                return host.toLowerCase(Locale.ROOT).replaceFirst("^www\\.", "");
            } catch (IllegalArgumentException e) {
                return null;
            }
        }
        return text.length() > MAX_CREDIT ? text.substring(0, MAX_CREDIT).trim() : text;
    }

    static String normalizeKey(String key) {
        if (key == null) {
            return "";
        }
        String folded = Normalizer.normalize(key.trim(), Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return folded.toLowerCase(Locale.ROOT).replaceAll("[\\s\\-]+", "_");
    }
}
