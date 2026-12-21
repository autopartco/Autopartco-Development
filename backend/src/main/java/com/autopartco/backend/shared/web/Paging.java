package com.autopartco.backend.shared.web;

import java.util.List;

import org.springframework.http.ResponseEntity;

/**
 * Paginado compatible hacia atrás: el cuerpo sigue siendo la lista y el total va en cabeceras
 * ({@code X-Total-Count}, {@code X-Total-Pages}, {@code X-Page}, {@code X-Size}). Sin {@code page} ni {@code size}
 * se devuelve la lista completa, como antes. {@code page} empieza en 0; {@code size} por defecto 24, máximo 100.
 */
public final class Paging {
    public static final int DEFAULT_SIZE = 24;
    public static final int MAX_SIZE = 100;

    private Paging() {
    }

    public static int page(Integer page) {
        return page == null ? 0 : Math.max(0, page);
    }

    /**
     * Tamaño de página: el pedido acotado a {@link #MAX_SIZE}. Sin {@code page} ni {@code size} es {@link #MAX_SIZE}
     * (B10: ningún listado devuelve más; quien necesita todo pide las páginas siguientes con {@code X-Total-Pages}).
     */
    public static int size(Integer page, Integer size) {
        if (size == null) {
            return page == null ? MAX_SIZE : DEFAULT_SIZE;
        }
        return Math.min(MAX_SIZE, Math.max(1, size));
    }

    /** Respuesta con la página ya cargada y el total de elementos. */
    public static <T> ResponseEntity<List<T>> of(List<T> items, long total, int page, int size) {
        long pages = (total + size - 1) / size;
        return ResponseEntity.ok()
                .header("X-Total-Count", String.valueOf(total))
                .header("X-Total-Pages", String.valueOf(pages))
                .header("X-Page", String.valueOf(page))
                .header("X-Size", String.valueOf(size))
                .body(List.copyOf(items));
    }
}
