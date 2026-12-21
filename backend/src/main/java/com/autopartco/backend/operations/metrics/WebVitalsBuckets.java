package com.autopartco.backend.operations.metrics;

import java.math.BigDecimal;
import java.util.Map;

/**
 * Histograma fijo de cada métrica RUM. La columna {@code web_vitals_daily.buckets} guarda los conteos por cubeta, así
 * que sumar lotes de varias instancias o tras un reinicio da el mismo p75 que si todo llegara junto. El p75 informado
 * es el límite superior de la cubeta que lo contiene (redondeo conservador); la última cubeta no tiene techo y se
 * informa con su límite inferior.
 */
final class WebVitalsBuckets {
    /** Milisegundos para LCP, INP y TTFB. */
    private static final double[] MILLIS = {50, 100, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1200, 1500, 1800,
            2000, 2500, 3000, 3500, 4000, 5000, 6000, 8000, 10000, 15000, 20000};
    /** CLS no tiene unidad. */
    private static final double[] SHIFT = {0.01, 0.025, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1.0};

    static final Map<String, Double> MAX_VALUE = Map.of("LCP", 60_000d, "INP", 60_000d, "TTFB", 60_000d, "CLS", 10d);

    private WebVitalsBuckets() {
    }

    static boolean known(String metric) {
        return MAX_VALUE.containsKey(metric);
    }

    /** Número de cubetas de la métrica: una por límite más la abierta. */
    static int size(String metric) {
        return bounds(metric).length + 1;
    }

    static int index(String metric, double value) {
        double[] bounds = bounds(metric);
        for (int i = 0; i < bounds.length; i++) {
            if (value <= bounds[i]) {
                return i;
            }
        }
        return bounds.length;
    }

    /** p75 del histograma; 0 si no hay muestras. */
    static BigDecimal p75(String metric, int[] counts) {
        long total = 0;
        for (int count : counts) {
            total += count;
        }
        if (total == 0) {
            return BigDecimal.ZERO;
        }
        double[] bounds = bounds(metric);
        long target = (long) Math.ceil(total * 0.75);
        long seen = 0;
        for (int i = 0; i < counts.length; i++) {
            seen += counts[i];
            if (seen >= target) {
                return BigDecimal.valueOf(bounds[Math.min(i, bounds.length - 1)]);
            }
        }
        return BigDecimal.valueOf(bounds[bounds.length - 1]);
    }

    private static double[] bounds(String metric) {
        return "CLS".equals(metric) ? SHIFT : MILLIS;
    }
}
