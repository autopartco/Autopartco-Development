package com.autopartco.backend.operations.metrics;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class WebVitalsBucketsTest {
    @Test
    void indexAndP75() {
        assertThat(WebVitalsBuckets.index("LCP", 50)).isZero();
        assertThat(WebVitalsBuckets.index("LCP", 2400)).isEqualTo(15);
        assertThat(WebVitalsBuckets.index("LCP", 50_000)).isEqualTo(WebVitalsBuckets.size("LCP") - 1);
        int[] counts = new int[WebVitalsBuckets.size("INP")];
        counts[WebVitalsBuckets.index("INP", 120)] = 1;
        assertThat(WebVitalsBuckets.p75("INP", counts)).isEqualByComparingTo("150");
        assertThat(WebVitalsBuckets.p75("INP", new int[WebVitalsBuckets.size("INP")])).isEqualByComparingTo("0");
        counts = new int[WebVitalsBuckets.size("CLS")];
        counts[counts.length - 1] = 2;
        assertThat(WebVitalsBuckets.p75("CLS", counts)).isEqualByComparingTo("1.0");
    }
}
