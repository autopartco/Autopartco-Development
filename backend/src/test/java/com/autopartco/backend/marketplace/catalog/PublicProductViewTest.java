package com.autopartco.backend.marketplace.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.autopartco.backend.core.catalog.ProductResponse;

class PublicProductViewTest {

    @Test
    void removesInternalKeysAndKeepsPublicOnes() {
        Map<String, Object> attrs = new LinkedHashMap<>();
        attrs.put("Foto fuente", "https://www.example.com/a/b.jpg");
        attrs.put("demand_weight", 3);
        attrs.put("Demanda peso", 3);
        attrs.put("catalog-batch", "B1");
        attrs.put("Stock Inicial", 10);
        attrs.put("unidades recomendadas", 4);
        attrs.put("recommended_units", 4);
        attrs.put("initial_stock", 9);
        attrs.put("garantía", "12 meses");
        attrs.put("posicion", "delantera");

        Map<String, Object> result = PublicProductView.publicAttributes(attrs);

        assertThat(result).containsOnlyKeys("garantía", "posicion");
    }

    @Test
    void photoCreditFromUrlIsDomainOnly() {
        assertThat(PublicProductView.photoCredit(Map.of("photo_source", "https://www.Example.com/x/y.jpg")))
                .isEqualTo("example.com");
    }

    @Test
    void photoCreditPrefersExplicitTextAndHandlesAbsence() {
        Map<String, Object> attrs = new LinkedHashMap<>();
        attrs.put("photo_source", "https://cdn.example.org/p.jpg");
        attrs.put("Créditos foto", "Foto: Acme");
        assertThat(PublicProductView.photoCredit(attrs)).isEqualTo("Foto: Acme");
        assertThat(PublicProductView.photoCredit(Map.of("garantia", "1"))).isNull();
        assertThat(PublicProductView.photoCredit(null)).isNull();
    }

    @Test
    void ofSanitizesResponseAndKeepsDescription() {
        Map<String, Object> attrs = new LinkedHashMap<>();
        attrs.put("photo_source", "https://img.test/z.jpg");
        attrs.put("condicion", "nuevo");
        ProductResponse in = new ProductResponse(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), "Sede",
                "Pastillas", "SKU", null, "desc", BigDecimal.TEN, BigDecimal.TEN, BigDecimal.ZERO, null, 1,
                UUID.randomUUID(), "Fab", true, UUID.randomUUID(), "NEW", false, attrs, List.of(), List.of());

        ProductResponse out = PublicProductView.of(in);

        assertThat(out.attributes()).containsOnlyKeys("condicion");
        assertThat(out.photoCredit()).isEqualTo("img.test");
        assertThat(out.description()).isEqualTo("desc");
        assertThat(in.attributes()).containsKey("photo_source");
    }
}
